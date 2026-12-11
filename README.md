# NYC Crime and Daylight Saving Time

An interactive scrollytelling article built with vanilla HTML, CSS, JavaScript, D3.js v7, and Scrollama to explore how Daylight Saving Time (DST) shifts the timing of reported NYPD crimes relative to sunset—without claiming DST causes overall crime to rise or fall.

## Team

- **Team Members**: *[Jackson Bennett, Arun Crispino, Mutsawashe Mlambo]*

## Project Structure

```text
.
├── index.html                  # Single-column scrollytelling article
├── css/styles.css              # Editorial layout & subtle day-to-night sky tint
├── js/
│   ├── script.js               # Section 4: Existing grouped bar chart + non-DST placebo toggle
│   └── story.js                # Sections 1–3: Sunset, 100-dot unit chart, and hourly reveal
├── scripts/
│   ├── get_sunset.py           # Computes daily NYC sunrise/sunset using `astral`
│   ├── simplify_precincts.py   # Simplifies NYC Open Data precinct GeoJSON
│   └── process_crime.py        # Aggregates 2.67M NYPD complaints into compact CSVs
├── data/processed/             # Compact CSVs & simplified GeoJSON loaded by the page
├── DATA_NOTES.md               # Dataset sources, transformations, row counts, schemas, samples
└── requirements.txt            # Python dependencies (`pandas`, `astral`)
```

## Running Locally

Serve the repository with any static HTTP server:

```bash
python3 -m http.server 8000
```

Then open [http://localhost:8000](http://localhost:8000) in your browser.

### Rebuilding Processed Data (Optional)

```bash
python3 -m pip install -r requirements.txt
python3 scripts/get_sunset.py
python3 scripts/process_crime.py
```

## Sources & Acknowledgments

- **NYPD Complaint Data Historic**: NYC Open Data (`2,675,174` rows, 2021–2025).
- **NYC Police Precincts**: NYC Open Data / Department of City Planning (`y76i-bdw7`).
- **Solar Calculations**: Computed for NYC (`40.7128°N, 74.0060°W`) with Python `astral`.
- **Inspiration**: Jennifer L. Doleac, Nicholas J. Sanders; Under the Cover of Darkness: How Ambient Light Influences Criminal Activity. The Review of Economics and Statistics 2015; 97 (5): 1093–1103. doi: https://doi.org/10.1162/REST_a_00547
