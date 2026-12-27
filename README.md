# BookMatch

A responsive book discovery and reading-library website built with plain HTML, CSS and JavaScript. Book data comes from the Google Books API. No API key or backend is required for the default public Google Books API usage.

## Run locally

Open `index.html` in a browser. For the most reliable local testing, serve the folder with a small static server, for example:

```bash
python -m http.server 8000
```

Then visit `http://localhost:8000`.

## Publish with your existing GitHub repository and GitHub Pages

1. Download/extract this project folder.
2. Open your existing GitHub repository and upload **the contents** of this folder to the repository's publishing branch (usually `main`). Keep `index.html`, `styles.css`, `app.js`, and `README.md` in the repository root.
3. In the repository, open **Settings → Pages**.
4. Under **Build and deployment**, choose **Deploy from a branch**.
5. Select your branch (usually `main`) and folder `/ (root)`, then click **Save**.
6. Wait for GitHub Pages to finish publishing. Open the URL shown in Settings → Pages.

If the repository already contains a site, make a backup before replacing files. You can also add these files alongside existing files if there are no filename conflicts.

## Data and privacy

- Your saved books, reading statuses, preferences and yearly goal are stored in this browser's `localStorage`.
- Data remains after refreshing the page, but it is local to this browser/device. It does not automatically sync between devices or browsers.
- Clearing browser site data will remove the saved library. There is no account or cloud backup.
- Book descriptions, covers, ratings and preview links are retrieved from Google Books. Availability and completeness depend on Google's data.

## Features

- Genre, author, mood and book-length preference controls.
- Google Books search and recommendations.
- Book covers, descriptions, authors, ratings, page counts and Google Books preview links where available.
- Reading shelves: Want to Read, Currently Reading and Finished.
- Dashboard with shelf counts and an editable annual reading goal.
- Responsive layout for desktop and mobile.
