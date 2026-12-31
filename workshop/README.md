# Map workshop

Grows a planet the way the Earth came about, and lets you paint on it. It stands alone: nothing in here uses the campaign app, and the app does not need it. The app has it as a separate entry in its menu, and the deployment publishes this folder next to it at `workshop/`. Opened with `?app`, it shows an arrow that leads back to the page above its own.

## Start it

It needs any web server, because browsers do not load modules from plain files:

```
python -m http.server 8000 --directory workshop
```

Then open <http://localhost:8000>. There is no build step and nothing to install.

## What happens when a world grows

1. A supercontinent breaks up and its plates drift for 200 million years (`plates.js`). The crust remembers what it went through: collisions, sea floor sinking under it, rifts, swamps, seas that dried up.
2. Mountains rise, and rivers carry them back to the sea (`water.js`).
3. January and July get their temperatures, winds and rain (`climate.js`). The winds drive the ocean currents, and those warm or cool the coasts (`ocean.js`).
4. An ice age lowers the sea, grinds valleys and leaves lakes behind (`ice.js`).
5. Biomes, soil, timber and fish follow from climate and rock. Ores and fuels lie where the past of the crust put them (`goods.js`).

`world.js` runs these steps. Closer up it grows finer windows out of the coarse planet, down to about 400 m a cell. The same place always looks the same.

## How close it is to the Earth

Averages of eight worlds with the standard settings:

| | Workshop | Earth |
|---|---|---|
| Median height of the land | 510 m | 500 m |
| Height that 1% of the land exceeds | 4,610 m | 4,900 m |
| Mean depth of the sea | 3,890 m | 3,690 m |
| Shallow shelf seas | 7.5% | 7.5% |
| Tropical / dry / mild / snowy / polar climate | 24 / 29 / 14 / 22 / 11% | 19 / 30 / 13 / 25 / 13% |
| Rain on land | 860 mm a year | 800 mm |
| Larger continents | 5.4 | 6 |

The worlds spread their land evenly over the globe, while the Earth has much of its land near the poles. With the land where the Earth has it, the same climate gives 780 mm of rain and 19 / 28 / 13 / 25 / 14%.

Rain by latitude is off by a tenth on average, most of all near the poles, which are a little too dry. Single worlds differ a lot from the average.

The numbers of mines are made up so that a map is neither empty nor covered. Where they lie, and that some peoples have no tin for a thousand miles, follows from the geology.

## How fast it is

On a laptop with 8 cores (Intel Core Ultra 5 325) the first world takes 0.5 to 0.6 seconds and later ones 0.3 to 0.45. Where Windows saves power, as it does with hidden windows, it is 1 to 1.4 seconds, and the first world after the browser starts takes about 3.

`loops.js` holds the heavy loops as plain functions. `swift.js` translates them into WebAssembly when the page opens. Without WebAssembly the same functions run as they are and give the same world, only slower. `worker.js` shares the work among up to six helpers (`painter.js`). The number of helpers doesn't change the world either.

Functions in `loops.js` may use only numbers and typed arrays. The comments behind their parameters give the types and are read by `swift.js`, so they have to be right.

## Taking it into the app

Two ways out exist today, and neither needs a change to the app:

- **Whole map** saves a 4096 × 2048 picture. Upload it under Maps.
- **World file** keeps the settings, every brush stroke, and the exact heights of the planet and of every close-up seen where you painted, to go on later (`files.js`). Everything comes back as it was. It takes about 1.7 MB, and 0.8 MB more for each of these close-ups. Files from before that still open, but their close-ups are worked out again.

To move the workshop itself, copy the folder. It talks to the page through `worker.js` only, so another page can use `world.js` and `goods.js` without the rest.
