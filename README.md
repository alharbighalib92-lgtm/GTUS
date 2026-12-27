# GTUS

Website for GTUS, Global Trade Under Sea: a concept for moving oil through undersea pipelines to sea hubs. Arabic first, with an English switch. A real-time 3D ocean scene at sunset follows the scroll.

## Run it

Open `index.html` in a browser. There is no build step and nothing to install.

## Files

| Path | What it holds |
| --- | --- |
| `index.html` | All page text: Arabic in the elements, English in `data-en` |
| `css/site.css` | Layout, colours and phone styles |
| `js/scene.js` | The 3D scene: ocean, splash, hub, tankers, Yanbu, pipeline, globe |
| `js/life.js` | Everything that moves by itself: dolphins, gulls, helicopter, boats, tower beams, fireworks, submarine, rays, seagrass, bubbles |
| `js/ui.js` | Language switch, camera stops, page motion, controls and the cost calculator |
| `data/shapes.js` | Outlines for the 3D lettering, from the Alexandria typeface (SIL Open Font License) |
| `data/land.js` | Land dots for the globe, from Natural Earth (public domain) |
| `vendor/three-r180.min.js` | three.js r180 (MIT) |

## Motion

The Stop motion button freezes everything. Visitors whose device asks for reduced motion start with it stopped. A tap on open water makes a splash.

## Before you share the numbers

The calculator is an illustrative estimate, not a quotation. Its starting values are the `value` attributes of the sliders in `index.html`. The cost per km is based on Nord Stream 2 (about €9.5 billion for about 1,230 km); hub cost, return, utilisation and running cost are assumptions.

The Made in Saudi lettering is an original design, not the official mark.
