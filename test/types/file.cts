import fullbleed = require('fullbleed');

const paths: fullbleed.FileOptions = { assetRoot: './site' };
const fromFile: Promise<fullbleed.RenderResult> = fullbleed.renderFile('site/index.htm', paths);
const prepared: Promise<fullbleed.PreparedFile> = fullbleed.prepareFile('site/index.htm', paths);
prepared.then(job => fullbleed.renderPdf(job));
