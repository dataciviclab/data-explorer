```js
import { renderBlocks } from "../import/blocks.js";
const geometrie = {};
geometrie.nuts3 = "geometria-non-registrata";
const nuts3 = await FileAttachment("../data/confini-non-registrati.geojson").json();
const geo = { nuts3, geometrie };
display(html`${renderBlocks(card.blocks, { html, plot, width, fmt, geo, d3 })}`);
```
