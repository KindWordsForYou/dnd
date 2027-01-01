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

`world.js` runs these steps. Peoples can then live on the finished land (see below). Closer up it grows finer windows out of the coarse planet, down to about 400 m a cell. The same place always looks the same.

## Nations

Pick a view next to **Resources** (nations, peoples, faiths, ideas, wealth and trade, population, ruins and monsters, or woods and fields), or open **Nations** in the tools, and the workshop lets peoples live on the land for 1,000 to 5,000 years. Drag the timeline or press **Play** to watch. A click on a place or a realm opens one page with everything about it: people, faiths, court, money, trade, wars, towns and the news that shaped them. Every town has people of its own with a temper and a goal, and every village one or two. A few families of the place have a story as well. Faiths and ideas have cards too, with their founders, branches and courts. Closer up you see roads, and armies on the march. **Chronicle** lists all the news, with a search, and next to it are all nations, the prayers of the year and the villains.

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

You can step in (`acts.js`): click a place and start a war, arrange a marriage, set the taxes, send somebody, bring a necromancer or an earthquake. Or play the gods: under **Prayers** people ask for help, and you grant it, stay silent, send a sign or punish them. Plan as much as you like, then let 5, 10 or 25 years pass. What came before stays the same.

`NATIONS.md` has the research, the rules and how the results compare with the Earth. 3,000 years take 7 to 8 seconds in the background, and the map can be used meanwhile.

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
