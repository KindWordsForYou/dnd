# Map workshop

Grows a planet the way the Earth came about, and lets you paint on it. It stands alone: nothing in here uses the campaign app, and the app does not need it. The app has it as a separate entry in its menu, and the deployment publishes this folder next to it at `workshop/`. Opened with `?app`, it shows an arrow that leads back to the page above its own.

## Start it

It needs any web server, because browsers do not load modules from plain files:

```
python -m http.server 8000 --directory workshop
```

Then open <http://localhost:8000>. There is no build step and nothing to install.

## What happens when a world grows

1. A supercontinent breaks up and its plates drift for 200 million years (`plates.js`). Sinking sea floor pulls them, the mantle drags on them, and thick crust floats higher than thin crust. The crust remembers what it went through: collisions, sea floor sinking under it, rifts, swamps, seas that dried up.
2. Mountains rise. The plate bends under their weight, so the ground beside them sinks, and rivers fill it with mud. Rivers carry the mountains back to the sea (`water.js`). The mud they bring builds plains, deltas and the shallow shelf around the continents. Where the sun takes more water than the rivers bring, a basin keeps its own lake or salt flat.
3. The sky sets how much light each latitude gets on each day (`orbit.js`). From that follow temperature, winds and rain in January, April, July and October (`climate.js`). The winds drive the ocean currents, and those warm or cool the coasts (`ocean.js`). Evaporation, rain, rivers and ice make the sea salty or fresh; where its water gets heavy enough it sinks, and warm water follows (`deep.js`, `solver.js`).
4. In an ice age, ice sheets grow from the snow, flow under their own weight and press the ground down (`ice.js`). They lower the sea, grind valleys and leave lakes, moraines and loess behind.
5. Star and moons raise tides (`tides.js`).
6. Biomes, soil, timber and fish follow from climate and rock. Ores and fuels lie where the past of the crust put them (`goods.js`).

`world.js` runs these steps. Peoples can then live on the finished land (see below). Closer up it grows finer windows out of the coarse planet, down to about 400 m a cell. The same place always looks the same.

## Star, orbit and moons

Under **Sky** you set the strength and mass of the star, all six elements of the planet's orbit, the tilt of its axis, the length of its day, and up to four moons with their mass and orbits. The page says what follows from it: the length of the year, full moons and eclipses, tides, how fast the day grows longer, and whether the moons can keep their places. **Earth and Moon** brings back the real values.

All of it goes into the climate except what can't matter there, such as where the planet stands on day 0; the page says so beside these fields. Moons reach the climate through the tides, which stir the deep sea. The planet's own size and mass can't be changed. Above a mean of about 30 °C the numbers only mean "overheated", and the page warns you then.

## Nations

Pick a view next to **Resources** (nations, peoples, faiths, ideas, wealth and trade, population, ruins and monsters, or woods and fields), or open **Nations** in the tools, and the workshop lets peoples live on the land for 1,000 to 5,000 years. The history begins at year 1 and waits for you. **+** and **−** go on or back by 5, 10, 25 or 100 years, also while the page of a village is open, so you can watch it change. **Play** lets the years run, and **To the end** tells everything at once (**Stop here** ends that early). Dragging the timeline works as well. Only the years you look at are worked out. Going back to a year between two pictures can take some seconds, because the history is lived through again up to there; the steps after that are quick. A click on a place or a realm opens one page with everything about it: people, faiths, court, money, trade, wars, towns and the news that shaped them. Every town has people of its own with a temper and a goal, and every village one or two. A few families of the place have a story as well. Faiths and ideas have cards too, with their founders, branches and courts. Closer up you see roads, and armies on the march. **Chronicle** lists all the news, with a search, and next to it are all nations, the prayers of the year and the villains.

Nobody places a realm by hand, and no realm follows a script:

1. `land.js` cuts the land into about 8,000 provinces along ridges and rivers, and works out what each has: soil, pasture, ores, harbors, sickness, old magic.
2. `people.js` turns that land into six values, such as equality or rank, and peace or war. Grain, canals, herds, mountains and harbors each teach something different. Species lean a little one way or another.
3. `history.js` lets it run in steps of five years. People multiply, move and learn from their neighbors. Goods travel, and towns grow where ways cross. Realms take up one of twelve ideas of how to rule and one of the faiths. Both decide whom they befriend, whom they fight, and how long they hold together.
4. `faiths.js` has the faiths: how they begin, spread, split, blend and sit at court. `causes.js` does the same for ideas of how to rule, with thinkers, risings and courts that copy one another. `economy.js` has the families of each province, the taxes and debts of realms, and the trade between them.
5. `houses.js` has the ruling families and vassals, `society.js` slaves, great lords, guilds and rights, `culture.js` great buildings, academies, books and borrowed words, `seas.js` fleets and pirates, `moves.js` refugees and peoples on the move, and `nature.js` forests, soil and the climate of the centuries.
6. `haunts.js` turns what is left behind into ruins, lost mines and lairs, and sends monsters and heroes there. `parties.js` puts parties of adventurers together.
7. `cast.js` has the characters, `villains.js` those who want the world and the monsters with a name, `woes.js` disasters, and `prayers.js` what people ask the gods for.
8. `families.js` brings single families to life where you click. They follow the numbers of the history and don't slow it down.

Rulers, prophets, droughts, plagues and inventions come by chance. The same world and the same number under **Another history** always give the same history. Sliders set the years, how warlike the world is, and how much magic and how many monsters it has. With Magic and Monsters at 0, Humans only and no gods, nothing supernatural is left. Gods can be switched off, and so can every species but humans.

You can step in (`acts.js`): click a place and start a war, arrange a marriage, set the taxes, send somebody, bring a necromancer or an earthquake. Or play the gods: under **Prayers** people ask for help, and you grant it, stay silent, send a sign or punish them. Plan as much as you like, then let 5, 10, 25 or 100 years pass. What came before stays the same.

`NATIONS.md` has the research, the rules and how the results compare with the Earth. 3,000 years take 7 to 8 seconds in the background, and the map can be used meanwhile.

## How close it is to the Earth

### Grown worlds

Averages of 16 worlds with the standard settings (seeds 401 to 416, which were not used to tune anything). Heights leave out land under ice sheets on both sides, and the Earth is measured on the same grid of 39 km.

| | Workshop | Single worlds | Earth |
|---|---|---|---|
| Median height of the land | 410 m | 320 to 560 m | 380 m |
| Height that 10% of the land exceeds | 1,390 m | 1,150 to 1,760 m | 1,440 m |
| Height that 1% of the land exceeds | 4,480 m | 3,000 to 5,260 m | 4,670 m |
| Land below 200 m | 33% | 25 to 39% | 30% |
| Mean depth of the sea | 4,420 m | 4,020 to 4,830 m | 3,690 m |
| Sea less than 200 m deep, share of the planet | 5.7% | 4.7 to 6.6% | 4.6% |
| Tropical / dry / mild / snowy / polar climate | 19 / 29 / 13 / 28 / 11% | | 19 / 30 / 13 / 25 / 13% |
| Rain on land | 800 mm a year | 600 to 940 mm | 800 mm |
| Water that rivers bring to the sea | 46,700 km³ a year | 33,800 to 63,600 | about 40,000 |
| Fall of the sea in the last ice age | 180 m | 80 to 320 m | about 130 m |

Several of these are no proof, because numbers in the code were tuned to them: the heights of the land, the mean temperature, the mean rain on land and the wear by rivers. Shares of climates, rivers and ice ages were not tuned on grown worlds.

### The real Earth

The better test gives the same code the real heights of the Earth and compares its weather with measurements (New et al. 2002). Climate numbers were tuned on the Americas and Australia only, so Africa and Eurasia are the honest half.

| | Before the physics | Now |
|---|---|---|
| Right main climate, all land | 67.0% | 72.1% |
| Right main climate, Americas and Australia (tuned) | 61.0% | 68.0% |
| Right main climate, Africa and Eurasia (test) | 70.5% | 74.5% |
| Yearly rain, correlation with the measured | 0.52 | 0.71 |
| Yearly rain, mean (measured: 799 mm) | 674 mm | 848 mm |
| January / July temperature, mean error | +2.4 / +2.3 °C | -0.6 / -0.2 °C |
| Rivers to the sea (measured: about 40,000 km³ a year) | 22,000 | 38,200 |
| Fall of the sea in the last ice age, without Greenland and Antarctica (measured: 121 m) | not worked out | 80 m |

The physics places more climates right on both halves. The test half is not quite untouched: the Congo's January rain helped to choose the form of the monsoon's law, though not its numbers.

### What it gets wrong

- **The monsoon is too weak in places.** Rain now follows the energy that the sun leaves in the air, and India's middle gets its share. Bengal still gets less than half of its rain, and the Horn of Africa and Arabia get several times too much.
- **The deep sea is too deep**, by about 700 m, and single peaks are too high. The largest river basins are about twice as large as on Earth, and rivers bring a sixth more water to the sea.
- **Ice ages are too strong on grown worlds and too weak on the real Earth.** Eastern Siberia gets much ice, where there was hardly any. Less CO2 alone brings no ice age; how cold it gets is fitted to the last one.
- **The sea carries too little heat north**, partly because the winds are too weak. Water sinks in the North Atlantic and not in the North Pacific, as it should, and keeps doing so with more or less rain, but half of it sinks too far north.
- **Tides** in the open sea fit, but they use up a quarter too much power, and single coasts are often wrong.
- **Rivers** run wrong where gorges are narrower than the grid, and the largest ones carry too little water.
- **Chance** still fills in what the grid is too coarse for: ragged coasts, small hills, showers, and which of several likely places gets an ore.

The numbers of most mines are made up so that a map is neither empty nor covered. Where they lie, and that some peoples have no tin for a thousand miles, follows from the geology.

### Sources

The numbers in the code come from about 140 papers, or were calibrated, chosen or guessed. The comments beside them up to commit `6db7027` say which. Since then they only name a few. For half of the papers only the abstract or an excerpt was checked, and for some 20 the exact number was not found there. Check a source before you rely on it. The erosion rate all rivers are tuned to (Willenbring et al. 2014) comes from a discussion paper whose review was never finished. The main ones:

| Part | From |
|---|---|
| Plates | Forsyth & Uyeda 1975, Conrad & Lithgow-Bertelloni 2004, Cogley 1984, McKenzie 1978, Cloos 1993 |
| Rivers and mud | Braun & Willett 2013, Yuan et al. 2019, Willenbring et al. 2014, Moosdorf et al. 2018, Turcotte & Schubert, Pérez-Gussinyé & Watts 2005, Priestley & Taylor 1972, Oudin et al. 2005, Choudhury 1999 |
| Star and orbits | Berger 1978, Eker et al. 2018, Kopparapu et al. 2014, Gladman 1993, Chambers et al. 1996 |
| Climate | North et al. 1981, Siler et al. 2018, Lindzen & Hou 1988, Bretherton et al. 2004, Held 1999, Peel et al. 2007 |
| Ocean | Stommel 1948, Godfrey 1989, Gnanadesikan 1999, Munk & Wunsch 1998, Roquet et al. 2015 |
| Tides | Arbic et al. 2004, Egbert & Ray 2000 and 2003, Jayne & St. Laurent 2001 |
| Ice | Huybrechts & Payne 1996, Abe-Ouchi et al. 2007, Bell & Laine 1985, Lambeck et al. 2014 |
| Rocks, soil and ores | Dürr et al. 2005, Lehner & Philippe 2025, Singer et al. 2008, Mosier et al. 2009, Leach et al. 2010 |

## How fast it is

On a laptop with 8 cores (Intel Core Ultra 5 325) the first world takes about 1.4 seconds and later ones 1.0 to 1.1. **New world** is quicker: while you look at one world, a second worker grows the next one and draws it, so a click only swaps the two, in 0.03 to 0.08 seconds. The same goes for **Grow** once a slider has rested for some seconds. If you click before the next world is ready, it takes up to a second. Nothing is grown ahead on painted worlds, in hidden windows, or on computers with little memory or few cores. All this is slower where Windows saves power.

`loops.js` holds the heavy loops as plain functions. `swift.js` translates them into WebAssembly when the page opens. Without WebAssembly the same functions run as they are and give the same world, only slower. `worker.js` shares the work among up to six helpers (`painter.js`). The number of helpers doesn't change the world either.

A finer window takes about 0.35 seconds, and all five levels from the whole planet to the closest view about 2. The helpers work out everything that doesn't hang on the land's height (small hills, rock, how the rain differs) while the worker carves the rivers. While you look around, the next window under the pointer is grown already, so it is usually there before you zoom in. This is off on painted worlds.

`view.js` draws on the graphics card. What only changes with the year, such as the colors and borders of provinces, is drawn once into small textures, and each picture then only looks it up. Layers that show amounts (people, wealth, woods, ruins and monsters) blend from one province to the next.

Functions in `loops.js` may use only numbers and typed arrays. The comments behind their parameters give the types and are read by `swift.js`, so they have to be right.

## Taking it into the app

Three ways out exist:

- **Whole map** saves a 4096 × 2048 picture. Upload it under Maps.
- **World file** keeps the settings, every brush stroke, the plan of the nations and a small rough copy of the land, to go on later (`files.js`, `rough.js`). It takes 13 to 16 KB, where it used to take 1.7 MB and 0.8 MB more for each painted close-up. The planet, the close-ups and the history are grown again from it, and come back exactly as they were in the same browser. Older files still open. They stay about 1.5 MB when saved again, because their close-ups can't be grown anew.
- **Pins for the app** saves the seats, great towns, holy places, ruins and lairs of the year on the timeline, along with the chronicle up to then. **Map with nations** in the same place saves the whole map with the borders of that year. In the app, upload the picture under Maps, open that map and press **Workshop pins**. The pins stay hidden from players until you show them, and the chronicle goes into your journal.

A new browser or a later version of the workshop may calculate a little differently, and small differences grow. The file has a checksum for that. If the land doesn't match, the workshop says so and uses the rough copy: continents, mountains and seas stay where they were, but small things and the history may differ.

To move the workshop itself, copy the folder. It talks to the page through `worker.js` only, so another page can use `world.js` and `goods.js` without the rest.
