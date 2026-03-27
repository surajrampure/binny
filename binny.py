#!/usr/bin/env python3

from __future__ import annotations

import argparse
import html
import json
import sys
import webbrowser
from pathlib import Path
from typing import Iterable

import pandas as pd
import plotly
from plotly.offline.offline import get_plotlyjs


GRADE_SCALE = [
    {"label": "A+", "cutoff": 97.0, "points": 4.0},
    {"label": "A", "cutoff": 93.0, "points": 4.0},
    {"label": "A-", "cutoff": 90.0, "points": 3.7},
    {"label": "B+", "cutoff": 87.0, "points": 3.3},
    {"label": "B", "cutoff": 83.0, "points": 3.0},
    {"label": "B-", "cutoff": 80.0, "points": 2.7},
    {"label": "C+", "cutoff": 77.0, "points": 2.3},
    {"label": "C", "cutoff": 73.0, "points": 2.0},
    {"label": "C-", "cutoff": 70.0, "points": 1.7},
    {"label": "D+", "cutoff": 67.0, "points": 1.3},
    {"label": "D", "cutoff": 63.0, "points": 1.0},
    {"label": "D-", "cutoff": 60.0, "points": 0.7},
]

LETTER_ORDER = [band["label"] for band in GRADE_SCALE] + ["E"]

NAME_COLUMN_CANDIDATES = [
    "name",
    "student",
    "student name",
    "full name",
    "full_name",
]

FIRST_NAME_CANDIDATES = [
    "first",
    "first name",
    "first_name",
    "given name",
    "given_name",
]

LAST_NAME_CANDIDATES = [
    "last",
    "last name",
    "last_name",
    "surname",
    "family name",
    "family_name",
]

GRADE_COLUMN_CANDIDATES = [
    "grade",
    "grades",
    "final grade",
    "final",
    "score",
    "percentage",
    "percent",
    "pct",
]

GRADE_COLUMN_HINTS = ["grade", "score", "percent"]


def normalize_column_name(name: object) -> str:
    normalized = str(name).strip().lower().replace("_", " ")
    return " ".join(normalized.split())


def build_column_map(columns: Iterable[object]) -> dict[str, str]:
    mapping: dict[str, str] = {}
    for column in columns:
        mapping[normalize_column_name(column)] = str(column)
    return mapping


def find_first_column(column_map: dict[str, str], candidates: Iterable[str]) -> str | None:
    for candidate in candidates:
        column = column_map.get(candidate)
        if column is not None:
            return column
    return None


def detect_grade_column(df: pd.DataFrame) -> str:
    column_map = build_column_map(df.columns)

    exact_match = find_first_column(column_map, GRADE_COLUMN_CANDIDATES)
    if exact_match is not None:
        return exact_match

    hinted_columns: list[str] = []
    for normalized, original in column_map.items():
        if any(hint in normalized for hint in GRADE_COLUMN_HINTS):
            hinted_columns.append(original)

    hinted_columns = list(dict.fromkeys(hinted_columns))
    if len(hinted_columns) == 1:
        return hinted_columns[0]

    numeric_candidates: list[str] = []
    for column in df.columns:
        converted = pd.to_numeric(df[column], errors="coerce")
        if converted.notna().sum() == 0:
            continue
        nonnegative = converted.dropna().ge(0).all()
        reasonable_upper_bound = converted.dropna().le(200).all()
        if nonnegative and reasonable_upper_bound:
            numeric_candidates.append(str(column))

    numeric_candidates = list(dict.fromkeys(numeric_candidates))
    if len(numeric_candidates) == 1:
        return numeric_candidates[0]

    available = ", ".join(str(column) for column in df.columns)
    raise ValueError(
        "Could not determine the grade column. Expected a column like "
        "'Grade' or a single numeric percentage column in a reasonable range. "
        f"Available columns: {available}"
    )


def detect_name_series(df: pd.DataFrame, grade_column: str) -> pd.Series | None:
    column_map = build_column_map(df.columns)

    name_column = find_first_column(column_map, NAME_COLUMN_CANDIDATES)
    if name_column is not None:
        return df[name_column].fillna("").astype(str).str.strip()

    first_column = find_first_column(column_map, FIRST_NAME_CANDIDATES)
    last_column = find_first_column(column_map, LAST_NAME_CANDIDATES)
    if first_column is not None and last_column is not None:
        first = df[first_column].fillna("").astype(str).str.strip()
        last = df[last_column].fillna("").astype(str).str.strip()
        return (first + " " + last).str.replace(r"\s+", " ", regex=True).str.strip()

    non_grade_columns = [str(column) for column in df.columns if str(column) != grade_column]
    if len(non_grade_columns) == 1:
        return df[non_grade_columns[0]].fillna("").astype(str).str.strip()

    return None


def summarize_row_numbers(mask: pd.Series) -> str:
    row_numbers = [str(index + 2) for index in mask[mask].index[:8]]
    suffix = "..." if mask.sum() > 8 else ""
    return ", ".join(row_numbers) + suffix


def duplicate_offsets(count: int, step: float = 0.08) -> list[float]:
    offsets: list[float] = []
    for index in range(count):
        if index == 0:
            offsets.append(0.0)
            continue
        magnitude = ((index + 1) // 2) * step
        sign = 1 if index % 2 else -1
        offsets.append(sign * magnitude)
    return offsets


def prepare_students(csv_path: Path) -> tuple[list[dict[str, float | int | str]], bool]:
    df = pd.read_csv(csv_path)
    if df.empty:
        raise ValueError("The CSV is empty.")

    grade_column = detect_grade_column(df)
    name_series = detect_name_series(df, grade_column)
    grade_series = pd.to_numeric(df[grade_column], errors="coerce")
    trimmed_df = df.fillna("").astype(str).apply(lambda series: series.str.strip())
    blank_row_mask = grade_series.isna() & trimmed_df.eq("").all(axis=1)

    if blank_row_mask.any():
        df = df.loc[~blank_row_mask].copy()
        if name_series is not None:
            name_series = name_series.loc[~blank_row_mask]
        grade_series = grade_series.loc[~blank_row_mask]

    invalid_grade_mask = grade_series.isna() | grade_series.lt(0)
    if invalid_grade_mask.any():
        rows = summarize_row_numbers(invalid_grade_mask)
        raise ValueError(
            "Grades must be numeric percentages greater than or equal to 0. "
            f"Invalid row(s): {rows}"
        )

    if name_series is None:
        has_student_names = False
        cleaned_name_series = pd.Series("", index=grade_series.index, dtype="string")
    else:
        cleaned_name_series = name_series.fillna("").astype(str).str.strip()
        has_student_names = cleaned_name_series.ne("").any()
        missing_name_mask = cleaned_name_series.eq("")
        if has_student_names and missing_name_mask.any():
            rows = summarize_row_numbers(missing_name_mask)
            raise ValueError(f"Missing student name in CSV row(s): {rows}")

        if not has_student_names:
            cleaned_name_series = pd.Series("", index=grade_series.index, dtype="string")

    students_df = pd.DataFrame(
        {
            "name": cleaned_name_series.astype(str).str.strip(),
            "grade": grade_series.astype(float),
            "rowNumber": grade_series.index.to_series().add(2).astype(int),
        }
    )

    students_df = students_df.sort_values(
        ["grade", "name", "rowNumber"],
        ascending=[True, True, True],
    ).reset_index(drop=True)

    students_df["y"] = 0.22
    for _, group_index in students_df.groupby("grade", sort=False).groups.items():
        offsets = duplicate_offsets(len(group_index))
        for row_index, offset in zip(group_index, offsets):
            students_df.at[row_index, "y"] = 0.22 + offset

    return students_df.to_dict(orient="records"), bool(has_student_names)


def ensure_plotly_asset(output_path: Path) -> str:
    asset_dir = output_path.parent / "binny.assets"
    asset_dir.mkdir(parents=True, exist_ok=True)

    asset_filename = f"plotly-{plotly.__version__}.min.js"
    asset_path = asset_dir / asset_filename

    if not asset_path.exists():
        asset_path.write_text(get_plotlyjs(), encoding="utf-8")

    return f"./{asset_dir.name}/{asset_filename}"


def build_html(app_payload: dict[str, object], plotly_script_src: str) -> str:
    base_dir = Path(__file__).resolve().parent
    page_title = html.escape(f"binny - {app_payload['dataset_label']}")
    payload_json = json.dumps(app_payload).replace("</", "<\\/")
    status_json = json.dumps(f"Loaded {app_payload['dataset_label']}.")
    index_html = (base_dir / "index.html").read_text(encoding="utf-8")
    styles_text = (base_dir / "styles.css").read_text(encoding="utf-8")
    app_js_text = (base_dir / "app.js").read_text(encoding="utf-8").replace("</script>", "<\\/script>")

    html_text = index_html.replace("<title>binny</title>", f"<title>{page_title}</title>")
    html_text = html_text.replace(
        '<link rel="stylesheet" href="./styles.css">',
        f"<style>\n{styles_text}\n  </style>",
    )
    html_text = html_text.replace(
        '<script defer src="./binny.assets/plotly-5.23.0.min.js"></script>',
        f'<script defer src="{html.escape(plotly_script_src, quote=True)}"></script>',
    )
    html_text = html_text.replace(
        '<script defer src="./app.js"></script>',
        "  <script>\n"
        f"    window.BINNY_INITIAL_APP_DATA = {payload_json};\n"
        f"    window.BINNY_INITIAL_APP_STATUS_MESSAGE = {status_json};\n"
        "  </script>\n"
        "  <script>\n"
        f"{app_js_text}\n"
        "  </script>",
    )

    return html_text


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Generate an interactive grade binning app from a CSV file."
    )
    parser.add_argument("csv_path", type=Path, help="Path to a CSV file with grades.")
    parser.add_argument(
        "-o",
        "--output",
        type=Path,
        help="Optional output HTML path. Defaults to <csv>.binny.html",
    )
    parser.add_argument(
        "--no-open",
        action="store_true",
        help="Generate the HTML without opening it in the browser.",
    )
    return parser.parse_args()


def main() -> int:
    args = parse_args()
    csv_path = args.csv_path.expanduser().resolve()

    if not csv_path.exists():
        print(f"CSV not found: {csv_path}", file=sys.stderr)
        return 1

    output_path = (
        args.output.expanduser().resolve()
        if args.output is not None
        else csv_path.with_suffix(".binny.html")
    )

    try:
        students, has_student_names = prepare_students(csv_path)
    except Exception as exc:
        print(f"Error: {exc}", file=sys.stderr)
        return 1

    dataset_slug = csv_path.stem.replace(" ", "_")
    payload = {
        "dataset_label": csv_path.name,
        "dataset_slug": dataset_slug,
        "students": students,
        "grade_scale": GRADE_SCALE,
        "letter_order": LETTER_ORDER,
        "has_student_names": has_student_names,
    }

    plotly_script_src = ensure_plotly_asset(output_path)
    html_text = build_html(payload, plotly_script_src)
    output_path.write_text(html_text, encoding="utf-8")

    print(f"Wrote interactive app to {output_path}")

    if not args.no_open:
        opened = webbrowser.open(output_path.as_uri())
        if not opened:
            print("The browser did not open automatically. Open the HTML file manually.", file=sys.stderr)

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
