# binny

`binny` is a static, client-side grade-binning app. Users upload a CSV in the browser, switch
between student-dot and histogram views, drag cutoff lines, and export the resulting cutoffs as
JSON. If names are absent, hover labels fall back to anonymous `Student N` labels. The CSV never
needs to leave the browser.

## Files

- `index.html`: GitHub Pages entrypoint
- `styles.css`: shared styling
- `app.js`: client-side CSV parsing, validation, and Plotly logic
- `binny.py`: standalone HTML exporter that embeds the same frontend app
- `sample_grades.csv`: local sample dataset
- `sample_grades.binny.html`: generated standalone export for the sample dataset
- `binny.assets/plotly-5.23.0.min.js`: bundled Plotly dependency

## GitHub Pages

1. Push this directory to a GitHub repository.
2. In the repository, open `Settings` -> `Pages`.
3. Under `Build and deployment`, choose `Deploy from a branch`.
4. Select your main branch and the repository root, then save.
5. GitHub Pages will publish the site at the repository's Pages URL.

Because the app is fully static, GitHub Pages only serves the HTML, CSS, JS, sample CSV, and
Plotly bundle. Uploaded CSV contents stay in the user's browser unless you later add analytics or
backend calls that inspect them.
