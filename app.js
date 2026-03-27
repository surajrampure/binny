const DEFAULT_GRADE_SCALE = [
  { label: "A+", cutoff: 97.0, points: 4.0 },
  { label: "A", cutoff: 93.0, points: 4.0 },
  { label: "A-", cutoff: 90.0, points: 3.7 },
  { label: "B+", cutoff: 87.0, points: 3.3 },
  { label: "B", cutoff: 83.0, points: 3.0 },
  { label: "B-", cutoff: 80.0, points: 2.7 },
  { label: "C+", cutoff: 77.0, points: 2.3 },
  { label: "C", cutoff: 73.0, points: 2.0 },
  { label: "C-", cutoff: 70.0, points: 1.7 },
  { label: "D+", cutoff: 67.0, points: 1.3 },
  { label: "D", cutoff: 63.0, points: 1.0 },
  { label: "D-", cutoff: 60.0, points: 0.7 }
];

const LETTER_ORDER = DEFAULT_GRADE_SCALE.map((band) => band.label).concat("E");

const NAME_COLUMN_CANDIDATES = [
  "name",
  "student",
  "student name",
  "full name",
  "full_name"
];

const FIRST_NAME_CANDIDATES = [
  "first",
  "first name",
  "first_name",
  "given name",
  "given_name"
];

const LAST_NAME_CANDIDATES = [
  "last",
  "last name",
  "last_name",
  "surname",
  "family name",
  "family_name"
];

const GRADE_COLUMN_CANDIDATES = [
  "grade",
  "grades",
  "final grade",
  "final",
  "score",
  "percentage",
  "percent",
  "pct"
];

const GRADE_COLUMN_HINTS = ["grade", "score", "percent"];
const CUTOFF_PRECISION_OPTIONS = [1, 2, 3];
const MAIN_PLOT_MODES = ["dots", "histogram"];

window.addEventListener("load", () => {
  const plotDiv = document.getElementById("grade-plot");
  const histogramDiv = document.getElementById("histogram-plot");
  const gpaValue = document.getElementById("gpa-value");
  const gpaDefaultValue = document.getElementById("gpa-default-value");
  const cutoffTableWrap = document.getElementById("cutoff-table-wrap");
  const datasetLabel = document.getElementById("dataset-label");
  const studentCount = document.getElementById("student-count");
  const statusBanner = document.getElementById("status-banner");
  const bottomPanels = document.getElementById("bottom-panels");
  const histogramPanel = document.getElementById("histogram-panel");
  const summaryPanel = document.getElementById("summary-panel");
  const csvInput = document.getElementById("csv-input");
  const loadSampleButton = document.getElementById("load-sample-button");
  const resetButton = document.getElementById("reset-button");
  const exportJsonButton = document.getElementById("export-json-button");
  const swapBottomCardsButton = document.getElementById("swap-bottom-cards-button");
  const columnSelectionModal = document.getElementById("column-selection-modal");
  const columnSelectionMessage = document.getElementById("column-selection-message");
  const columnSelectionGradeSelect = document.getElementById("column-selection-grade");
  const columnSelectionNameSelect = document.getElementById("column-selection-name");
  const columnSelectionApplyButton = document.getElementById("column-selection-apply-button");
  const columnSelectionCancelButton = document.getElementById("column-selection-cancel-button");
  const plotModeButtons = Array.from(document.querySelectorAll("[data-plot-mode]"));
  const precisionButtons = Array.from(document.querySelectorAll("[data-cutoff-precision]"));

  const state = {
    appData: null,
    cutoffs: [],
    defaultScale: DEFAULT_GRADE_SCALE.map((band) => ({ ...band })),
    defaultCutoffByLabel: Object.fromEntries(
      DEFAULT_GRADE_SCALE.map((band) => [band.label, band.cutoff])
    ),
    cutoffPrecision: 1,
    plotMode: "dots",
    summaryFirst: false,
    relayoutHookAttached: false,
    pendingColumnSelection: null
  };

  const letterColors = {
    "A+": "#1f3552",
    "A": "#2f4a6d",
    "A-": "#476488",
    "B+": "#3e7a62",
    "B": "#4f8c6f",
    "B-": "#6ba07e",
    "C+": "#c15a1d",
    "C": "#d9772b",
    "C-": "#e3934a",
    "D+": "#b95d47",
    "D": "#c87b60",
    "D-": "#d99a7c",
    "E": "#8d2b2b"
  };

  function clamp(value, lower, upper) {
    return Math.max(lower, Math.min(upper, value));
  }

  function precisionFactor(precision = state.cutoffPrecision) {
    return 10 ** precision;
  }

  function cutoffStep(precision = state.cutoffPrecision) {
    return 1 / precisionFactor(precision);
  }

  function roundToPrecision(value, precision = state.cutoffPrecision) {
    const factor = precisionFactor(precision);
    return Math.round(value * factor) / factor;
  }

  function ceilToPrecision(value, precision = state.cutoffPrecision) {
    const factor = precisionFactor(precision);
    return Math.ceil(value * factor) / factor;
  }

  function formatCutoff(value) {
    return roundToPrecision(value).toFixed(state.cutoffPrecision);
  }

  function formatGrade(value) {
    return roundToPrecision(value).toFixed(state.cutoffPrecision);
  }

  function escapeHtml(value) {
    return String(value)
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;")
      .replaceAll("'", "&#39;");
  }

  function cleanWhitespace(value) {
    return String(value).replace(/\s+/g, " ").trim();
  }

  function showStatus(message, tone = "info") {
    statusBanner.textContent = message;
    statusBanner.className = tone === "info" ? "status-banner" : "status-banner " + tone;
  }

  function visualizationMessageHtml(message, tone = "info") {
    const classes = tone === "error" ? "panel-message error" : "panel-message";
    return '<div class="' + classes + '">' + escapeHtml(message) + "</div>";
  }

  function showVisualizationMessage(message, tone = "info") {
    const html = visualizationMessageHtml(message, tone);
    plotDiv.innerHTML = html;
    histogramDiv.innerHTML = html;
  }

  function showSummaryPlaceholder(message) {
    gpaValue.textContent = "--";
    gpaValue.style.color = "";
    gpaDefaultValue.textContent = "--";
    cutoffTableWrap.innerHTML = '<div class="empty-summary">' + escapeHtml(message) + "</div>";
  }

  function setControlsEnabled(enabled) {
    resetButton.disabled = !enabled;
    exportJsonButton.disabled = !enabled;
  }

  function updateDatasetMeta(appData) {
    if (appData === null) {
      datasetLabel.textContent = "No CSV loaded";
      studentCount.textContent = "--";
      return;
    }

    datasetLabel.textContent = appData.dataset_label;
    studentCount.textContent = String(appData.students.length);
  }

  function showNoDataState(plotMessage, tone = "info") {
    updateDatasetMeta(null);
    setControlsEnabled(false);
    showVisualizationMessage(plotMessage, tone);
    showSummaryPlaceholder("Upload a CSV or load the sample dataset to see GPA and cutoffs.");
  }

  function normalizeColumnName(name) {
    return String(name).trim().toLowerCase().replaceAll("_", " ").replace(/\s+/g, " ");
  }

  function buildColumnMap(columns) {
    const mapping = {};
    for (const column of columns) {
      mapping[normalizeColumnName(column)] = column;
    }
    return mapping;
  }

  function findFirstColumn(columnMap, candidates) {
    for (const candidate of candidates) {
      if (columnMap[candidate] !== undefined) {
        return columnMap[candidate];
      }
    }
    return null;
  }

  function createGradeColumnSelectionError(headers, message) {
    const error = new Error(message);
    error.code = "GRADE_COLUMN_SELECTION_REQUIRED";
    error.headers = headers.slice();
    return error;
  }

  function summarizeRowNumbers(rowNumbers) {
    const preview = rowNumbers.slice(0, 8).map(String).join(", ");
    return rowNumbers.length > 8 ? preview + "..." : preview;
  }

  function isBlankDataRow(row, headers) {
    return headers.every((header) => cleanWhitespace(row[header]) === "");
  }

  function duplicateOffsets(count, step = 0.08) {
    const offsets = [];
    for (let index = 0; index < count; index += 1) {
      if (index === 0) {
        offsets.push(0.0);
        continue;
      }

      const magnitude = Math.floor((index + 1) / 2) * step;
      const sign = index % 2 === 1 ? 1 : -1;
      offsets.push(sign * magnitude);
    }
    return offsets;
  }

  function parseNumericCell(value) {
    const trimmed = String(value).trim();
    if (trimmed === "") {
      return Number.NaN;
    }

    if (!/^[-+]?(?:\d+\.?\d*|\.\d+)$/.test(trimmed)) {
      return Number.NaN;
    }

    const parsed = Number(trimmed);
    return Number.isFinite(parsed) ? parsed : Number.NaN;
  }

  function parseCsv(text) {
    const normalized = String(text).replace(/^\uFEFF/, "");
    const rows = [];
    let row = [];
    let field = "";
    let inQuotes = false;

    for (let index = 0; index < normalized.length; index += 1) {
      const character = normalized[index];

      if (inQuotes) {
        if (character === '"') {
          if (normalized[index + 1] === '"') {
            field += '"';
            index += 1;
          } else {
            inQuotes = false;
          }
        } else {
          field += character;
        }
        continue;
      }

      if (character === '"') {
        inQuotes = true;
      } else if (character === ",") {
        row.push(field);
        field = "";
      } else if (character === "\n") {
        row.push(field);
        rows.push(row);
        row = [];
        field = "";
      } else if (character === "\r") {
        if (normalized[index + 1] === "\n") {
          index += 1;
        }
        row.push(field);
        rows.push(row);
        row = [];
        field = "";
      } else {
        field += character;
      }
    }

    if (inQuotes) {
      throw new Error("The CSV appears to end inside a quoted field.");
    }

    row.push(field);
    rows.push(row);

    const nonEmptyRows = rows.filter((candidate) =>
      candidate.some((value) => String(value).trim() !== "")
    );

    if (nonEmptyRows.length === 0) {
      throw new Error("The CSV is empty.");
    }

    const headers = nonEmptyRows[0].map((header) => String(header).trim());
    if (headers.length === 0) {
      throw new Error("The CSV is empty.");
    }

    if (headers.some((header) => header === "")) {
      throw new Error("The CSV header row contains an empty column name.");
    }

    const dataRows = nonEmptyRows.slice(1).map((cells, rowIndex) => {
      if (cells.length > headers.length) {
        throw new Error("CSV row " + (rowIndex + 2) + " has more columns than the header row.");
      }

      const paddedCells = headers.map((_, cellIndex) => cells[cellIndex] ?? "");
      const record = { __rowNumber: rowIndex + 2 };

      headers.forEach((header, cellIndex) => {
        record[header] = String(paddedCells[cellIndex] ?? "");
      });

      return record;
    });

    return { headers, rows: dataRows };
  }

  function detectGradeColumn(rows, headers) {
    const columnMap = buildColumnMap(headers);

    const exactMatch = findFirstColumn(columnMap, GRADE_COLUMN_CANDIDATES);
    if (exactMatch !== null) {
      return exactMatch;
    }

    const hintedColumns = [];
    Object.entries(columnMap).forEach(([normalized, original]) => {
      if (GRADE_COLUMN_HINTS.some((hint) => normalized.includes(hint))) {
        hintedColumns.push(original);
      }
    });

    const uniqueHints = Array.from(new Set(hintedColumns));
    if (uniqueHints.length === 1) {
      return uniqueHints[0];
    }

    const numericCandidates = headers.filter((header) => {
      const values = rows
        .map((row) => parseNumericCell(row[header]))
        .filter((value) => Number.isFinite(value));

      if (values.length === 0) {
        return false;
      }

      return values.every((value) => value >= 0 && value <= 200);
    });

    if (numericCandidates.length === 1) {
      return numericCandidates[0];
    }

    throw createGradeColumnSelectionError(
      headers,
      "Could not determine the grade column. Expected a column like 'Grade' " +
      "or a single numeric percentage column in a reasonable range. Available columns: " +
      headers.join(", ")
    );
  }

  function buildNameGetter(headers, gradeColumn, selection = { mode: "auto" }) {
    if (selection.mode === "none") {
      return () => "";
    }

    if (selection.mode === "column") {
      if (!headers.includes(selection.column)) {
        throw new Error("The selected name column could not be found in the CSV.");
      }
      return (row) => row[selection.column];
    }

    const columnMap = buildColumnMap(headers);

    const nameColumn = findFirstColumn(columnMap, NAME_COLUMN_CANDIDATES);
    if (nameColumn !== null) {
      return (row) => row[nameColumn];
    }

    const firstColumn = findFirstColumn(columnMap, FIRST_NAME_CANDIDATES);
    const lastColumn = findFirstColumn(columnMap, LAST_NAME_CANDIDATES);
    if (firstColumn !== null && lastColumn !== null) {
      return (row) => cleanWhitespace(row[firstColumn] + " " + row[lastColumn]);
    }

    const nonGradeColumns = headers.filter((header) => header !== gradeColumn);
    if (nonGradeColumns.length === 1) {
      return (row) => row[nonGradeColumns[0]];
    }

    return null;
  }

  function slugifyDatasetLabel(label) {
    const stem = String(label).replace(/\.[^.]+$/, "").trim();
    return stem === "" ? "binny" : stem.replace(/\s+/g, "_");
  }

  function buildAppDataFromParsedCsv(parsed, datasetName, selection = null) {
    if (parsed.rows.length === 0) {
      throw new Error("The CSV only contains a header row.");
    }

    const gradeColumn = selection === null
      ? detectGradeColumn(parsed.rows, parsed.headers)
      : selection.gradeColumn;

    if (!parsed.headers.includes(gradeColumn)) {
      throw new Error("The selected grade column could not be found in the CSV.");
    }

    const nameGetter = buildNameGetter(
      parsed.headers,
      gradeColumn,
      selection === null ? { mode: "auto" } : selection.nameSelection
    );
    const invalidGradeRows = [];
    const preparedStudents = [];
    const namedCandidates = [];

    for (const row of parsed.rows) {
      const grade = parseNumericCell(row[gradeColumn]);
      const rowIsBlank = isBlankDataRow(row, parsed.headers);

      if (rowIsBlank && Number.isNaN(grade)) {
        continue;
      }

      if (!Number.isFinite(grade) || grade < 0) {
        invalidGradeRows.push(row.__rowNumber);
        continue;
      }

      namedCandidates.push({
        name: nameGetter === null ? "" : cleanWhitespace(nameGetter(row)),
        grade,
        rowNumber: row.__rowNumber
      });
    }

    if (invalidGradeRows.length > 0) {
      throw new Error(
        "Grades must be numeric percentages greater than or equal to 0. Invalid row(s): " +
        summarizeRowNumbers(invalidGradeRows)
      );
    }

    if (namedCandidates.length === 0) {
      throw new Error("The CSV does not contain any student records.");
    }

    const hasAnyProvidedName = namedCandidates.some((student) => student.name !== "");
    const missingNameRows = namedCandidates
      .filter((student) => student.name === "")
      .map((student) => student.rowNumber);
    const useAnonymousLabels = !hasAnyProvidedName;

    if (!useAnonymousLabels && missingNameRows.length > 0) {
      throw new Error("Missing student name in CSV row(s): " + summarizeRowNumbers(missingNameRows));
    }

    namedCandidates.forEach((student) => {
      preparedStudents.push({
        name: useAnonymousLabels ? "" : student.name,
        grade: student.grade,
        rowNumber: student.rowNumber,
        hoverLabel: useAnonymousLabels ? "" : student.name
      });
    });

    if (useAnonymousLabels) {
      preparedStudents
        .slice()
        .sort((left, right) => {
          if (left.grade !== right.grade) {
            return right.grade - left.grade;
          }
          return left.rowNumber - right.rowNumber;
        })
        .forEach((student, index) => {
          student.hoverLabel = "Student " + (index + 1);
        });
    }

    preparedStudents.sort((left, right) => {
      if (left.grade !== right.grade) {
        return left.grade - right.grade;
      }
      if (left.name !== right.name) {
        return left.name.localeCompare(right.name);
      }
      return left.rowNumber - right.rowNumber;
    });

    preparedStudents.forEach((student) => {
      student.y = 0.22;
    });

    const groupedIndices = new Map();
    preparedStudents.forEach((student, index) => {
      const key = student.grade.toFixed(10);
      if (!groupedIndices.has(key)) {
        groupedIndices.set(key, []);
      }
      groupedIndices.get(key).push(index);
    });

    groupedIndices.forEach((indices) => {
      const offsets = duplicateOffsets(indices.length);
      indices.forEach((studentIndex, offsetIndex) => {
        preparedStudents[studentIndex].y = 0.22 + offsets[offsetIndex];
      });
    });

    return {
      dataset_label: datasetName,
      dataset_slug: slugifyDatasetLabel(datasetName),
      students: preparedStudents,
      grade_scale: DEFAULT_GRADE_SCALE.map((band) => ({ ...band })),
      letter_order: LETTER_ORDER.slice(),
      has_student_names: !useAnonymousLabels
    };
  }

  function buildAppDataFromCsvText(text, datasetName, selection = null) {
    return buildAppDataFromParsedCsv(parseCsv(text), datasetName, selection);
  }

  function normalizeLoadedAppData(appData) {
    const normalizedStudents = appData.students.map((student, index) => ({
      ...student,
      name: cleanWhitespace(student.name ?? ""),
      hoverLabel: cleanWhitespace(student.hoverLabel ?? ""),
      rowNumber: Number.isFinite(student.rowNumber) ? student.rowNumber : index + 2,
      grade: Number(student.grade),
      y: Number.isFinite(student.y) ? Number(student.y) : 0.22
    }));

    const hasStudentNames = typeof appData.has_student_names === "boolean"
      ? appData.has_student_names
      : normalizedStudents.some((student) => student.name !== "");

    if (hasStudentNames) {
      normalizedStudents.forEach((student) => {
        if (student.hoverLabel === "") {
          student.hoverLabel = student.name;
        }
      });
    } else {
      normalizedStudents.forEach((student) => {
        student.name = "";
        student.hoverLabel = "";
      });

      normalizedStudents
        .slice()
        .sort((left, right) => {
          if (left.grade !== right.grade) {
            return right.grade - left.grade;
          }
          return left.rowNumber - right.rowNumber;
        })
        .forEach((student, index) => {
          student.hoverLabel = "Student " + (index + 1);
        });
    }

    return {
      ...appData,
      students: normalizedStudents,
      grade_scale: (appData.grade_scale || DEFAULT_GRADE_SCALE).map((band) => ({ ...band })),
      letter_order: Array.isArray(appData.letter_order)
        ? appData.letter_order.slice()
        : LETTER_ORDER.slice(),
      has_student_names: hasStudentNames
    };
  }

  function nameSelectionValue(selection) {
    if (selection.mode === "column") {
      return "column:" + selection.column;
    }

    return selection.mode;
  }

  function parseNameSelectionValue(value) {
    if (value === "auto" || value === "none") {
      return { mode: value };
    }

    if (value.startsWith("column:")) {
      return { mode: "column", column: value.slice("column:".length) };
    }

    return { mode: "none" };
  }

  function guessNameSelection(headers, gradeColumn) {
    const columnMap = buildColumnMap(headers);
    const explicitNameColumn = findFirstColumn(columnMap, NAME_COLUMN_CANDIDATES);
    if (explicitNameColumn !== null && explicitNameColumn !== gradeColumn) {
      return { mode: "column", column: explicitNameColumn };
    }

    const firstColumn = findFirstColumn(columnMap, FIRST_NAME_CANDIDATES);
    const lastColumn = findFirstColumn(columnMap, LAST_NAME_CANDIDATES);
    if (firstColumn !== null && lastColumn !== null) {
      return { mode: "auto" };
    }

    const nonGradeColumns = headers.filter((header) => header !== gradeColumn);
    if (nonGradeColumns.length === 1) {
      return { mode: "column", column: nonGradeColumns[0] };
    }

    return { mode: "none" };
  }

  function setSelectOptions(select, options) {
    select.replaceChildren(
      ...options.map((option) => {
        const element = document.createElement("option");
        element.value = option.value;
        element.textContent = option.label;
        return element;
      })
    );
  }

  function updateNameColumnOptions(headers, gradeColumn, preferredValue = null) {
    const options = [
      { value: "auto", label: "Auto-detect names" },
      { value: "none", label: "No names provided" }
    ].concat(
      headers
        .filter((header) => header !== gradeColumn)
        .map((header) => ({ value: "column:" + header, label: header }))
    );

    setSelectOptions(columnSelectionNameSelect, options);

    const fallbackValue = nameSelectionValue(guessNameSelection(headers, gradeColumn));
    const nextValue = options.some((option) => option.value === preferredValue)
      ? preferredValue
      : (options.some((option) => option.value === fallbackValue) ? fallbackValue : "none");

    columnSelectionNameSelect.value = nextValue;
  }

  function closeColumnSelectionModal() {
    columnSelectionModal.hidden = true;
  }

  function settleColumnSelection(settle) {
    if (state.pendingColumnSelection === null) {
      return;
    }

    const pending = state.pendingColumnSelection;
    state.pendingColumnSelection = null;
    closeColumnSelectionModal();
    settle(pending);
  }

  function cancelColumnSelection() {
    settleColumnSelection(({ reject }) => {
      reject(new Error("Column selection cancelled."));
    });
  }

  function promptForColumnSelection(headers, message) {
    if (state.pendingColumnSelection !== null) {
      cancelColumnSelection();
    }

    return new Promise((resolve, reject) => {
      state.pendingColumnSelection = {
        headers: headers.slice(),
        resolve,
        reject
      };

      columnSelectionMessage.textContent = message;
      setSelectOptions(
        columnSelectionGradeSelect,
        headers.map((header) => ({ value: header, label: header }))
      );
      columnSelectionGradeSelect.value = headers[0] ?? "";
      updateNameColumnOptions(headers, columnSelectionGradeSelect.value);
      columnSelectionModal.hidden = false;
      columnSelectionGradeSelect.focus();
    });
  }

  function defaultSummary() {
    return summarize(state.defaultScale);
  }

  function currentStudents() {
    return state.appData === null ? [] : state.appData.students;
  }

  function currentLetterOrder() {
    return state.appData === null ? LETTER_ORDER : state.appData.letter_order;
  }

  function visibleMin() {
    const students = currentStudents();
    const minimumGrade = Math.min(...students.map((student) => student.grade));
    return roundToPrecision(Math.max(0, minimumGrade - 5));
  }

  function visibleMax() {
    const students = currentStudents();
    const minimum = visibleMin();
    const maximumGrade = Math.max(...students.map((student) => student.grade));
    const rawMaximum = ceilToPrecision(Math.max(102, maximumGrade));
    return rawMaximum > minimum ? rawMaximum : ceilToPrecision(minimum + 1);
  }

  function hexToRgb(hex) {
    const normalized = hex.replace("#", "");
    return {
      r: Number.parseInt(normalized.slice(0, 2), 16),
      g: Number.parseInt(normalized.slice(2, 4), 16),
      b: Number.parseInt(normalized.slice(4, 6), 16)
    };
  }

  function mixHexColors(startHex, endHex, amount) {
    const start = hexToRgb(startHex);
    const end = hexToRgb(endHex);
    const t = clamp(amount, 0, 1);
    const channels = ["r", "g", "b"].map((channel) => {
      const blended = Math.round(start[channel] + ((end[channel] - start[channel]) * t));
      return blended.toString(16).padStart(2, "0");
    });
    return "#" + channels.join("");
  }

  function gpaColorAnchors() {
    const anchors = [{ points: 0.0, color: letterColors.E }];
    const seenPoints = new Set([0.0]);

    for (const band of state.cutoffs.slice().reverse()) {
      if (seenPoints.has(band.points)) {
        continue;
      }
      anchors.push({ points: band.points, color: letterColors[band.label] });
      seenPoints.add(band.points);
    }

    return anchors;
  }

  function colorForGpa(value) {
    if (!Number.isFinite(value)) {
      return "";
    }

    const anchors = gpaColorAnchors();
    if (value <= anchors[0].points) {
      return anchors[0].color;
    }

    for (let index = 1; index < anchors.length; index += 1) {
      const lower = anchors[index - 1];
      const upper = anchors[index];
      if (value <= upper.points) {
        const span = upper.points - lower.points;
        const amount = span === 0 ? 1 : (value - lower.points) / span;
        return mixHexColors(lower.color, upper.color, amount);
      }
    }

    return anchors[anchors.length - 1].color;
  }

  function displayBandEntries() {
    const minimum = visibleMin();
    const maximum = visibleMax();
    return state.cutoffs.map((band, bandIndex) => ({
      ...band,
      bandIndex,
      displayX: Math.min(Math.max(band.cutoff, minimum), maximum)
    }));
  }

  function gradePointsMap(scale) {
    const points = { E: 0.0 };
    for (const band of scale) {
      points[band.label] = band.points;
    }
    return points;
  }

  function assignLetter(grade, scale) {
    for (const band of scale) {
      if (grade >= band.cutoff) {
        return band.label;
      }
    }
    return "E";
  }

  function normalizeScaleCutoffs(scale, precision = state.cutoffPrecision) {
    if (scale.length === 0) {
      return [];
    }

    const step = cutoffStep(precision);
    const normalized = scale.map((band) => ({
      ...band,
      cutoff: roundToPrecision(band.cutoff, precision)
    }));

    normalized[0].cutoff = Math.min(normalized[0].cutoff, roundToPrecision(visibleMax(), precision));
    for (let index = 1; index < normalized.length; index += 1) {
      normalized[index].cutoff = Math.min(
        normalized[index].cutoff,
        roundToPrecision(normalized[index - 1].cutoff - step, precision)
      );
    }

    normalized[normalized.length - 1].cutoff = Math.max(
      0,
      roundToPrecision(normalized[normalized.length - 1].cutoff, precision)
    );

    for (let index = normalized.length - 2; index >= 0; index -= 1) {
      normalized[index].cutoff = Math.max(
        normalized[index].cutoff,
        roundToPrecision(normalized[index + 1].cutoff + step, precision)
      );
    }

    return normalized;
  }

  function clampCutoff(index, value) {
    const epsilon = cutoffStep();
    const upper =
      index === 0 ? visibleMax() : state.cutoffs[index - 1].cutoff - epsilon;
    const lower =
      index === state.cutoffs.length - 1 ? 0.0 : state.cutoffs[index + 1].cutoff + epsilon;
    return roundToPrecision(Math.max(lower, Math.min(upper, value)));
  }

  function summarize(scale) {
    const pointsByLetter = gradePointsMap(scale);
    const counts = Object.fromEntries(currentLetterOrder().map((letter) => [letter, 0]));
    let totalPoints = 0;

    const gradedStudents = currentStudents().map((student) => {
      const letter = assignLetter(student.grade, scale);
      const points = pointsByLetter[letter];
      counts[letter] += 1;
      totalPoints += points;
      return { ...student, letter, points };
    });

    return {
      gradedStudents,
      counts,
      averagePoints: gradedStudents.length === 0 ? null : totalPoints / gradedStudents.length
    };
  }

  function buildCutoffShapes() {
    return displayBandEntries().slice().reverse().map((entry) => ({
      type: "line",
      xref: "x",
      yref: "paper",
      x0: entry.displayX,
      x1: entry.displayX,
      y0: 0.06,
      y1: 0.94,
      editable: true,
      line: {
        color: "#c15a1d",
        width: 3,
        dash: "dot"
      }
    }));
  }

  function buildCutoffAnnotations() {
    const entries = displayBandEntries();
    const groups = new Map();

    for (const entry of entries) {
      const key = entry.displayX.toFixed(6);
      if (!groups.has(key)) {
        groups.set(key, []);
      }
      groups.get(key).push(entry);
    }

    return entries.map((entry) => {
      const group = groups.get(entry.displayX.toFixed(6));
      const groupIndex = group.findIndex((candidate) => candidate.bandIndex === entry.bandIndex);
      const yPosition = group.length > 1 ? 1.03 - (groupIndex * 0.11) : 1.06;

      return {
        x: entry.displayX,
        y: yPosition,
        xref: "x",
        yref: "paper",
        text:
          "<b>" + entry.label + "</b><br>" +
          formatCutoff(entry.cutoff) +
          "<br><span style='color:#7e8794;'>" +
          formatCutoff(state.defaultCutoffByLabel[entry.label]) +
          "</span>",
        showarrow: false,
        align: "center",
        font: {
          family: "Avenir Next, Avenir, Helvetica Neue, Helvetica, Arial, sans-serif",
          size: 12,
          color: "#00274c"
        },
        bgcolor: "rgba(255, 249, 239, 0.92)",
        bordercolor: "rgba(0, 39, 76, 0.14)",
        borderpad: 7
      };
    });
  }

  function hoverLabelStyle() {
    return {
      bgcolor: "rgba(255, 249, 239, 0.96)",
      bordercolor: "rgba(0, 39, 76, 0.14)",
      font: {
        family: "Avenir Next, Avenir, Helvetica Neue, Helvetica, Arial, sans-serif",
        size: 13,
        color: "#00274c"
      }
    };
  }

  function mainPlotLayout(minimum, maximum, yaxis, extraLayout = {}) {
    return {
      margin: { t: 96, r: 28, b: 58, l: 48 },
      paper_bgcolor: "rgba(255,255,255,0)",
      plot_bgcolor: "rgba(255,255,255,0)",
      showlegend: false,
      title: {
        text: "",
        subtitle: {
          text: ""
        }
      },
      font: {
        family: "Avenir Next, Avenir, Helvetica Neue, Helvetica, Arial, sans-serif",
        color: "#00274c"
      },
      hoverlabel: hoverLabelStyle(),
      hovermode: "closest",
      xaxis: {
        title: "Percent Grade",
        range: [minimum, maximum],
        tick0: minimum,
        dtick: 5,
        showgrid: true,
        gridcolor: "rgba(0, 39, 76, 0.12)",
        zeroline: false,
        linecolor: "rgba(0, 39, 76, 0.28)",
        mirror: false,
        fixedrange: true
      },
      yaxis,
      shapes: buildCutoffShapes(),
      annotations: buildCutoffAnnotations(),
      ...extraLayout
    };
  }

  function studentDotsData(summary, entries) {
    return [
      {
        type: "scatter",
        mode: "markers",
        x: summary.gradedStudents.map((student) => student.grade),
        y: summary.gradedStudents.map((student) => student.y),
        customdata: summary.gradedStudents.map((student) => [
          student.hoverLabel,
          formatGrade(student.grade),
          student.letter
        ]),
        hovertemplate:
          "<b>%{customdata[0]}</b><br>%{customdata[1]}%<br>%{customdata[2]}<extra></extra>",
        marker: {
          size: 12,
          color: summary.gradedStudents.map((student) => letterColors[student.letter]),
          line: {
            color: "rgba(255,255,255,0.9)",
            width: 1.4
          }
        }
      },
      {
        type: "scatter",
        mode: "markers",
        x: entries.map((entry) => entry.displayX),
        y: entries.map(() => -0.6),
        text: entries.map((entry) => entry.label),
        customdata: entries.map((entry) => formatCutoff(entry.cutoff)),
        hovertemplate: "%{text} cutoff<br>%{customdata}%%<extra></extra>",
        marker: {
          size: 11,
          color: "#00274c",
          symbol: "diamond"
        }
      }
    ];
  }

  function mainHistogramBinSize() {
    return 1;
  }

  function numericHistogramYMax(students, minimum, maximum, binSize) {
    const binCount = Math.max(1, Math.ceil((maximum - minimum) / binSize));
    const counts = new Array(binCount).fill(0);

    students.forEach((student) => {
      let binIndex = Math.floor((student.grade - minimum) / binSize);
      binIndex = clamp(binIndex, 0, binCount - 1);
      counts[binIndex] += 1;
    });

    return Math.max(4, Math.max(0, ...counts) + 1);
  }

  function mainHistogramData(summary, minimum, maximum) {
    const binSize = mainHistogramBinSize();

    return currentLetterOrder()
      .map((letter) => {
        const grades = summary.gradedStudents
          .filter((student) => student.letter === letter)
          .map((student) => student.grade);

        if (grades.length === 0) {
          return null;
        }

        return {
          type: "histogram",
          name: letter,
          x: grades,
          autobinx: false,
          bingroup: "grade-distribution",
          xbins: {
            start: minimum,
            end: maximum,
            size: binSize
          },
          hovertemplate:
            "<b>" + letter + "</b><br>%{y} student(s)<br>Bin center: %{x:.1f}%<extra></extra>",
          marker: {
            color: letterColors[letter],
            line: {
              color: "rgba(255,255,255,0.5)",
              width: 0.6
            }
          },
          opacity: 0.94
        };
      })
      .filter(Boolean);
  }

  function mainFigure(summary) {
    const entries = displayBandEntries();
    const minimum = visibleMin();
    const maximum = visibleMax();

    if (state.plotMode === "histogram") {
      const binSize = mainHistogramBinSize();
      const histogramYMax = numericHistogramYMax(summary.gradedStudents, minimum, maximum, binSize);
      const histogramYAxis = {
        title: "Students",
        range: [0, histogramYMax],
        showgrid: true,
        gridcolor: "rgba(0, 39, 76, 0.12)",
        zeroline: false,
        linecolor: "rgba(0, 39, 76, 0.28)",
        fixedrange: true
      };

      if (histogramYMax <= 20) {
        histogramYAxis.tickmode = "linear";
        histogramYAxis.tick0 = 0;
        histogramYAxis.dtick = 1;
      }

      return {
        data: mainHistogramData(summary, minimum, maximum),
        layout: mainPlotLayout(minimum, maximum, histogramYAxis, {
          barmode: "stack"
        })
      };
    }

    const scatterLayout = mainPlotLayout(minimum, maximum, {
      visible: false,
      range: [-0.75, 0.72],
      fixedrange: true
    });
    scatterLayout.xaxis.fixedrange = false;
    scatterLayout.dragmode = "pan";

    return {
      data: studentDotsData(summary, entries),
      layout: scatterLayout
    };
  }

  function histogramFigure(summary) {
    const letters = currentLetterOrder();
    const counts = letters.map((letter) => summary.counts[letter]);
    const maxBinCount = Math.max(0, ...counts);
    const histogramYMax = Math.max(currentStudents().length / 2, maxBinCount);

    return {
      data: [
        {
          type: "bar",
          x: letters,
          y: counts,
          text: counts,
          hoverinfo: "skip",
          textposition: "outside",
          cliponaxis: false,
          marker: {
            color: letters.map((letter) => letterColors[letter]),
            line: {
              color: "rgba(0, 39, 76, 0.14)",
              width: 1
            }
          }
        }
      ],
      layout: {
        margin: { t: 12, r: 12, b: 44, l: 44 },
        paper_bgcolor: "rgba(255,255,255,0)",
        plot_bgcolor: "rgba(255,255,255,0)",
        showlegend: false,
        dragmode: false,
        title: {
          text: "",
          subtitle: {
            text: ""
          }
        },
        font: {
          family: "Avenir Next, Avenir, Helvetica Neue, Helvetica, Arial, sans-serif",
          color: "#00274c"
        },
        hovermode: false,
        xaxis: {
          title: "Letter Grade",
          categoryorder: "array",
          categoryarray: letters,
          showgrid: false,
          ticks: "",
          showline: false,
          fixedrange: true
        },
        yaxis: {
          title: "Students",
          range: [0, histogramYMax],
          showgrid: false,
          ticks: "",
          showline: false,
          zeroline: false,
          fixedrange: true
        }
      }
    };
  }

  function renderSummary(summary, fallbackSummary) {
    if (summary.averagePoints === null) {
      gpaValue.textContent = "--";
      gpaValue.style.color = "";
    } else {
      gpaValue.textContent = summary.averagePoints.toFixed(3);
      gpaValue.style.color = colorForGpa(summary.averagePoints);
    }

    if (fallbackSummary.averagePoints === null) {
      gpaDefaultValue.textContent = "--";
    } else {
      gpaDefaultValue.textContent = fallbackSummary.averagePoints.toFixed(3);
    }

    const cutoffLabels = state.cutoffs.map((band) => band.label).concat("E");
    const currentValues = state.cutoffs.map((band) => formatCutoff(band.cutoff));
    currentValues.push("&lt; " + formatCutoff(state.cutoffs[state.cutoffs.length - 1].cutoff));
    const defaultValues = state.defaultScale.map((band) => formatCutoff(state.defaultCutoffByLabel[band.label]));
    defaultValues.push("&lt; " + formatCutoff(state.defaultScale[state.defaultScale.length - 1].cutoff));

    cutoffTableWrap.innerHTML =
      '<table class="cutoff-table">' +
        "<thead><tr><th>Scale</th>" +
          cutoffLabels.map((label) => "<th>" + label + "</th>").join("") +
        "</tr></thead>" +
        "<tbody>" +
          "<tr><td>Current</td>" +
            currentValues.map((value) => "<td>" + value + "</td>").join("") +
          "</tr>" +
          '<tr class="cutoff-default"><td>Default</td>' +
            defaultValues.map((value) => "<td>" + value + "</td>").join("") +
          "</tr>" +
        "</tbody>" +
      "</table>";
  }

  function renderAll() {
    if (state.appData === null) {
      return;
    }

    const summary = summarize(state.cutoffs);
    const fallbackSummary = defaultSummary();
    const mainPlot = mainFigure(summary);
    const bars = histogramFigure(summary);
    const showScatterModeBar = state.plotMode === "dots";

    Promise.all([
      Promise.resolve(
        Plotly.react(plotDiv, mainPlot.data, mainPlot.layout, {
          responsive: true,
          displaylogo: false,
          displayModeBar: showScatterModeBar,
          editable: true,
          edits: {
            annotationPosition: false,
            annotationText: false,
            axisTitleText: false,
            colorbarPosition: false,
            colorbarTitleText: false,
            legendPosition: false,
            legendText: false,
            shapePosition: true,
            titleText: false
          },
          scrollZoom: showScatterModeBar,
          modeBarButtonsToRemove: [
            "select2d",
            "lasso2d",
            "hoverCompareCartesian",
            "toggleSpikelines"
          ]
        })
      ),
      Promise.resolve(
        Plotly.react(histogramDiv, bars.data, bars.layout, {
          responsive: true,
          displaylogo: false,
          displayModeBar: false
        })
      )
    ]).then(() => {
      if (!state.relayoutHookAttached) {
        plotDiv.on("plotly_relayout", handleRelayout);
        state.relayoutHookAttached = true;
      }
    }).catch((error) => {
      console.error(error);
      showVisualizationMessage("The interactive plots failed to render.", "error");
      showStatus("The interactive plots failed to render.", "error");
    });

    renderSummary(summary, fallbackSummary);
  }

  function handleRelayout(eventData) {
    if (!eventData || state.appData === null) {
      return;
    }

    const shapeBandOrder = displayBandEntries().slice().reverse().map((entry) => entry.bandIndex);
    const movedShapes = new Map();

    Object.entries(eventData).forEach(([key, value]) => {
      const match = key.match(/^shapes\[(\d+)\]\.x[01]$/);
      if (!match) {
        return;
      }

      const shapeIndex = Number(match[1]);
      const bandIndex = shapeBandOrder[shapeIndex];
      if (bandIndex === undefined) {
        return;
      }

      movedShapes.set(bandIndex, Number(value));
    });

    if (movedShapes.size === 0) {
      return;
    }

    for (const [index, rawValue] of movedShapes.entries()) {
      if (!Number.isFinite(rawValue) || state.cutoffs[index] === undefined) {
        continue;
      }
      state.cutoffs[index].cutoff = clampCutoff(index, rawValue);
    }

    renderAll();
  }

  function renderSettingsControls() {
    plotModeButtons.forEach((button) => {
      const isActive = button.dataset.plotMode === state.plotMode;
      button.classList.toggle("is-active", isActive);
      button.setAttribute("aria-pressed", String(isActive));
    });

    precisionButtons.forEach((button) => {
      const isActive = Number(button.dataset.cutoffPrecision) === state.cutoffPrecision;
      button.classList.toggle("is-active", isActive);
      button.setAttribute("aria-pressed", String(isActive));
    });
  }

  function setPlotMode(mode) {
    if (!MAIN_PLOT_MODES.includes(mode) || mode === state.plotMode) {
      return;
    }

    state.plotMode = mode;
    renderSettingsControls();
    if (state.appData !== null) {
      renderAll();
    }
  }

  function setCutoffPrecision(precision) {
    if (!CUTOFF_PRECISION_OPTIONS.includes(precision) || precision === state.cutoffPrecision) {
      return;
    }

    state.cutoffPrecision = precision;
    if (state.appData !== null) {
      state.cutoffs = normalizeScaleCutoffs(state.cutoffs, precision);
    }

    renderSettingsControls();
    if (state.appData !== null) {
      renderAll();
    }
  }

  function updateBottomPanelOrder() {
    const targetPanel = state.summaryFirst ? summaryPanel : histogramPanel;
    targetPanel.appendChild(swapBottomCardsButton);
    bottomPanels.classList.toggle("summary-first", state.summaryFirst);

    const nextActionLabel = state.summaryFirst
      ? "Show Letter Grade Distribution First"
      : "Show GPA and Cutoffs First";

    swapBottomCardsButton.setAttribute("aria-label", nextActionLabel);
    swapBottomCardsButton.setAttribute("title", nextActionLabel);
    swapBottomCardsButton.setAttribute("aria-pressed", String(state.summaryFirst));
  }

  function loadAppData(appData, successMessage) {
    state.appData = normalizeLoadedAppData(appData);
    state.defaultScale = state.appData.grade_scale.map((band) => ({ ...band }));
    state.defaultCutoffByLabel = Object.fromEntries(
      state.defaultScale.map((band) => [band.label, band.cutoff])
    );
    state.cutoffs = normalizeScaleCutoffs(state.defaultScale);

    updateDatasetMeta(state.appData);
    setControlsEnabled(true);
    showStatus(successMessage, "success");
    renderAll();
  }

  async function loadCsvText(text, datasetName, successMessage) {
    const parsed = parseCsv(text);
    let appData;

    try {
      appData = buildAppDataFromParsedCsv(parsed, datasetName);
    } catch (error) {
      if (error && error.code === "GRADE_COLUMN_SELECTION_REQUIRED") {
        showStatus("Choose the grade and name columns to continue.", "info");
        const selection = await promptForColumnSelection(parsed.headers, error.message);
        appData = buildAppDataFromParsedCsv(parsed, datasetName, selection);
      } else {
        throw error;
      }
    }

    loadAppData(appData, successMessage);
  }

  csvInput.addEventListener("change", async (event) => {
    const file = event.target.files && event.target.files[0];
    if (!file) {
      return;
    }

    try {
      const text = await file.text();
      await loadCsvText(text, file.name, "Loaded " + file.name + " locally.");
    } catch (error) {
      console.error(error);
      showStatus(error.message || "The CSV could not be loaded.", "error");
      if (state.appData === null) {
        showNoDataState(error.message || "The CSV could not be loaded.", "error");
      }
    } finally {
      csvInput.value = "";
    }
  });

  loadSampleButton.addEventListener("click", async () => {
    try {
      showStatus("Loading sample_grades.csv...", "info");
      const response = await fetch("./sample_grades.csv", { cache: "no-store" });
      if (!response.ok) {
        throw new Error("Could not load sample_grades.csv.");
      }

      const text = await response.text();
      await loadCsvText(text, "sample_grades.csv", "Loaded sample_grades.csv locally.");
    } catch (error) {
      console.error(error);
      showStatus(error.message || "Could not load the sample dataset.", "error");
      if (state.appData === null) {
        showNoDataState(error.message || "Could not load the sample dataset.", "error");
      }
    }
  });

  resetButton.addEventListener("click", () => {
    if (state.appData === null) {
      return;
    }

    state.cutoffs = normalizeScaleCutoffs(state.defaultScale);
    renderAll();
    showStatus("Reset cutoffs to the default scale.", "info");
  });

  exportJsonButton.addEventListener("click", () => {
    if (state.appData === null) {
      return;
    }

    const payload = Object.fromEntries(
      state.cutoffs.map((band) => [band.label, roundToPrecision(band.cutoff)])
    );

    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = state.appData.dataset_slug + ".cutoffs.json";
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
  });

  plotModeButtons.forEach((button) => {
    button.addEventListener("click", () => {
      setPlotMode(button.dataset.plotMode);
    });
  });

  precisionButtons.forEach((button) => {
    button.addEventListener("click", () => {
      setCutoffPrecision(Number(button.dataset.cutoffPrecision));
    });
  });

  columnSelectionGradeSelect.addEventListener("change", () => {
    if (state.pendingColumnSelection === null) {
      return;
    }

    updateNameColumnOptions(
      state.pendingColumnSelection.headers,
      columnSelectionGradeSelect.value,
      columnSelectionNameSelect.value
    );
  });

  columnSelectionApplyButton.addEventListener("click", () => {
    settleColumnSelection(({ resolve }) => {
      resolve({
        gradeColumn: columnSelectionGradeSelect.value,
        nameSelection: parseNameSelectionValue(columnSelectionNameSelect.value)
      });
    });
  });

  columnSelectionCancelButton.addEventListener("click", cancelColumnSelection);

  columnSelectionModal.addEventListener("click", (event) => {
    if (event.target === columnSelectionModal) {
      cancelColumnSelection();
    }
  });

  swapBottomCardsButton.addEventListener("click", () => {
    state.summaryFirst = !state.summaryFirst;
    updateBottomPanelOrder();
  });

  renderSettingsControls();
  updateBottomPanelOrder();

  if (typeof Plotly === "undefined") {
    const message = "Plotly did not load. Keep index.html next to the binny.assets folder.";
    showStatus(message, "error");
    showNoDataState(message, "error");
    return;
  }

  if (window.BINNY_INITIAL_APP_DATA) {
    const initialMessage = window.BINNY_INITIAL_APP_STATUS_MESSAGE ||
      ("Loaded " + window.BINNY_INITIAL_APP_DATA.dataset_label + ".");
    loadAppData(window.BINNY_INITIAL_APP_DATA, initialMessage);
  } else {
    showStatus("Upload a CSV or load the sample dataset to begin.", "info");
    showNoDataState("Upload a CSV or load the sample dataset to start.");
  }
});
