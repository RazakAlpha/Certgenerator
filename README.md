# College Certificate Generator

A simple web app for batch-generating college certificates. Upload a blank certificate background, paste student details as JSON, customize layout and body text, then preview and export PDFs.

## Features

- **Certificate background** — Upload a blank template image (PNG/JPEG) as the certificate backdrop.
- **Student data (JSON)** — Paste an array of student records; each record drives one certificate in the preview.
- **Body text templates** — Use built-in presets (e.g. RM, NAC, RGN) or write your own with placeholders (`{{name}}`, `{{class}}`, `{{date}}`, etc.) that fill automatically from the JSON.
- **Layout controls** — Adjust position and size of the name, body block, index number, and curved serial number.
- **Export** — Print from the browser, download a single multi-page PDF, or a ZIP of individual PDFs per student.

Settings and custom body presets are saved in the browser (`localStorage`).

## Student JSON format

Each student object can include:

| Field | Description |
|-------|-------------|
| `name` | Student name (shown prominently on the certificate) |
| `program` | Program name |
| `class` | Class or grade (e.g. PASS, DISTINCTION) |
| `date` | Award date text |
| `indexNumber` | Index number |
| `serialNumber` | Serial number (rendered on a curved path at the bottom) |

Example:

```json
[
  {
    "name": "MWINE EVANS",
    "program": "Nurse Assistant",
    "date": "13th, December 2020",
    "class": "PASS",
    "indexNumber": "RNAC311418",
    "serialNumber": "100020183114"
  }
]
```

## Run locally

**Prerequisites:** Node.js

1. Install dependencies:
   ```bash
   npm install
   ```
2. Start the dev server:
   ```bash
   npm run dev
   ```
3. Open the URL shown in the terminal (typically `http://localhost:4200`).

### Other scripts

| Command | Description |
|---------|-------------|
| `npm run build` | Production build |
| `npm run preview` | Serve the production build locally |

## Tech stack

- Angular (standalone components)
- Tailwind CSS
- jsPDF, html2canvas, JSZip, file-saver for PDF export
