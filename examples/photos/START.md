# Render your photo sheet

Unzip the project before running it. Choose either Python or Node.js. Run
the commands in the directory containing this file. Use a new directory
for each project. Rendering again replaces that script's PDF.

## Python 3.10 or later

Use a virtual environment and install the pinned wheel.

```sh
python -m pip install fullbleed==2.5.53
python render.py
```

Open `sheet-python.pdf`. The Python script uses Fullbleed's bundled Inter
and the included DM Serif Display.

## Node.js 22 or later

```sh
npm install --ignore-scripts
npm run render
```

Open `sheet-node.pdf`. Node uses the same Fullbleed 0.12.1 package and
engine 2.5.51 as the browser. The Python engine is newer. Output can
differ between versions. Check your final file before printing.

## Make another sheet

- Change the title and captions in `sheet.html`. Escape text as HTML.
- Edit margins, colors and type in `print.css`. The frame positions and
  dimensions are in points, with 72 points to an inch.
- Replace files in `assets/` with other JPEGs using the same names and
  aspect ratios. Prepare the new images first, including any rotation,
  crop and metadata removal. The scripts embed the files you give them.
- Run the script again. Use it in a build or folder workflow to repeat
  the same layout. Return to the editor to change the number of photos.

The exported images are prepared JPEG frames, including any padding or
crop. Keep your original files. Review the images and visible text before
sharing the ZIP. The Fullbleed license and font license in this project
apply to the software and font respectively. You retain your own images.

[Photo editor](https://fullbleed-engine.github.io/fullbleed-node/photos/) ·
[Fullbleed documentation](https://docs.fullbleed.dev/guides/photos-to-pdf/)
