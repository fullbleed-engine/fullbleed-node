// SPDX-License-Identifier: MIT
'use strict';

// Same source as the editable ticket in the public playground walkthrough.
module.exports = {
  html: `<main>
  <section>
    <header>TIDEPOOL AQUARIUM &nbsp; / &nbsp; LATE SERIES</header>
    <h1>After Hours</h1>
    <p>Lantern tour of the kelp forest</p>
    <footer>FRI 09 JUL &nbsp; · &nbsp; 19:30 &nbsp; · &nbsp; NORTH PIER</footer>
  </section>
  <aside>
    ADMIT ONE
    <div>08</div>
    GALLERY
  </aside>
</main>
`,
  css: `@page { size: 420pt 180pt; margin: 0; background: #063d42; }
* { box-sizing: border-box; margin: 0; }
body { font: 10pt Inter; color: #fff7db; }
main { display: flex; }
section { width: 312pt; padding: 22pt; }
header, footer, aside { font-size: 8pt; font-weight: 650; letter-spacing: 1pt; }
header, h1 { color: #adf5ce; }
h1 { font: 42pt/1.1 'DM Serif Display'; margin: 16pt 0 3pt; }
footer { border-top: 1pt solid #62928b; margin-top: 18pt; padding-top: 10pt; }
aside {
  width: 108pt;
  height: 180pt;
  background: #ffb38d;
  border-left: 2pt dashed #063d42;
  color: #063d42;
  text-align: center;
  padding-top: 30pt;
}
aside div { font: 72pt/1 'Bebas Neue'; margin: 12pt 0; }
`,
};
