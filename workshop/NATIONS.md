# Nations: what the research says and a plan

Nothing of this is built yet. "Found" is what a source says. "Plan" is my own design on top of it, and its numbers are starting points to tune.

## What the sources say

**Growth of empires.** Turchin and others simulated the Old World from 1500 BCE to 1500 CE on cells of 100 km. Border cells attack one another; a larger and better organized state wins more often, height helps the defender, rivers make desert farmable, coasts can attack over the sea. Institutions that hold large groups together arise rarely and are lost easily. They survive where war is hard, and war was hardest near the steppe, where horsemen came from. The model explained 65% of the variation in where empires stood. Without the effect of military technology that fell to 16%, and without the effect of height to 48% ([PNAS 2013](https://pmc.ncbi.nlm.nih.gov/articles/PMC3799307)). It has no population in it. Bennett's later model adds population and nomad confederations, and gets the sizes of states about right ([PLoS ONE 2022](https://pmc.ncbi.nlm.nih.gov/articles/PMC8754308/); I could read only the abstract).

**People and food.** Foragers live at 0.01 to 1 person per km², herders at 1 to 2, shifting farmers at 20 to 30 per km² of used land, and medieval England at about 150 per km² of fields ([Smil](https://muse.jhu.edu/books/9780262312264/9780262312264-12.pdf)).

**Trade.** Moving goods by sea was far cheaper than by river, and by river far cheaper than by wagon. One estimate for Rome is 1 : 5 : 28; prices from Diocletian's edict give an even larger gap ([ORBIS](https://www.cambridge.org/core/journals/journal-of-roman-archaeology/article/shape-of-the-roman-world-modelling-imperial-connectivity/E61006878912791FDEE7CFAD95530770)).

**Technology.** Among peoples without contact, the larger ones advanced faster ([Kremer 1993](https://gwern.net/doc/economics/1993-kremer.pdf)). How many others one can learn from may matter more than numbers alone ([Baldini](https://www.biorxiv.org/content/10.1101/001529v2.full.pdf)).

**Resources.** Tin is the bottleneck of bronze: Cornwall and Devon gave about 2.5 million tonnes in all, the Ore Mountains about 0.3 ([Antiquity 2025](https://www.cambridge.org/core/journals/antiquity/article/from-lands-end-to-the-levant-did-britains-tin-sources-transform-the-bronze-age-in-europe-and-the-mediterranean/2330F3B6498B210DA61B89026A1F38EA)). Bog iron lay all over the north and needed only charcoal, clay and water ([Bog iron](https://en.wikipedia.org/wiki/Bog_iron)). England turned to coal when wood ran short, and coke took decades to spread after 1709 ([World History Encyclopedia](https://www.worldhistory.org/article/2201/coal-mining-in-the-british-industrial-revolution/)).

**Religion.** One model treats faiths like strains that compete: missionaries convert, believers fall away, and now and then a faith splits ([arXiv 2601.11436](https://arxiv.org/html/2601.11436v1)). It leaves out mixed faiths, which the plan would need. Whether gods who judge people come before or after large states is disputed: the 2019 study that said "after" was retracted and redone ([Nature](https://www.doi.org/10.1038/S41586-021-03655-4), [critique](https://pure.mpg.de/pubman/item/item_3241739_7/component/file_3241750/Beheim_Corrected_PsyArXiv_2019.pdf)). So the plan ties neither to the other.

**Magic.** I found no serious numbers on casters per head, only opinions. This has to be a slider.

**Peoples.** From the [2024 free rules](https://www.dndbeyond.com/sources/dnd/free-rules/character-origins): elves live about 750 years, gnomes 425, dwarves 350, halflings 150, the others about 80. Dwarves and orcs see 120 feet in the dark; elves, gnomes, dragonborn and tieflings 60.

**Other generators.** Azgaar's cultures spread outward while the cost of a cell (biome, water, height) stays within their drive to expand ([wiki](https://github-wiki-see.page/m/Azgaar/Fantasy-Map-Generator/wiki/Culture-types)). Dwarf Fortress runs its history year by year and keeps it as a legend one can read.

## Plan

**The land.** About 10,000 provinces of roughly 120 km, cut along rivers and ridges, each with what `goods.js` already knows: soil, timber, fish, ores. One step is five years. 3,000 years should run in a few seconds, shown as an animation like the birth of the world.

**What a province holds.** People by species, faith, known techniques, an owner, a town.

**One step**
1. *Food and people.* Soil, climate and technique set how many can live there. Fast breeders fill up first.
2. *Trade.* Goods flow along the cheapest way: sea 1, river 5, road 28. Towns grow where ways cross.
3. *Technique.* New ideas come with numbers and contact, but each needs its goods in reach: bronze needs copper and tin, iron needs ore and timber, steam needs coal and iron.
4. *States.* They grow, fight over borders, split when they become too large to hold together, and fall apart in famine or after a weak heir.
5. *Faith.* It spreads by missionaries, along trade, and by order of a ruler. Faiths split and mix.
6. *Chronicle.* Every founding, war, plague and miracle is written down with its reason.

**What makes it D&D**

| Species | In the simulation |
|---|---|
| Elves | Few children, long memory: techniques and grudges are hardly ever lost. Forests |
| Dwarves | Live inside mountains, find ore that others miss, slow to grow, hard to conquer |
| Gnomes | Invent more, hide well, small realms |
| Halflings | Good farmers, few wars, spread quietly along rivers |
| Humans | Grow and change fastest, live anywhere |
| Orcs | Tireless, strong in attack, at home underground and on plains |
| Goliaths | High mountains where nobody else lives |
| Dragonborn | Clans; each ancestry shrugs off heat, cold or poison, so some thrive in extreme lands |
| Tieflings | Seldom a realm of their own; communities in the towns of others |

These are leanings of cultures, not fates: a province of orcs may become a republic of scholars.

**Magic** is one more resource: ley lines and wells, partly along old plate seams, partly by chance. It rises with learning. Sliders set how common it is and how far it replaces machines. Its effects stay simple: druids raise harvests, clerics soften plagues, wizards link far towns by portal, and too much of it can leave a wasteland. Mithral and adamantine would join the ores.

**Gods** can be told to exist or not. If they do, they answer their faithful now and then.

## Order of work

1. Provinces, people and food, checked against Earth's densities and town sizes.
2. Trade and techniques. Test: bronze appears late where tin is far away.
3. States and wars. Test: sizes of states, and empires that rise and fall instead of one that takes all.
4. Species, magic and faith, each with a slider and an off switch.
5. Chronicle, timeline to scrub through, names, and a way into the app as pins and journal entries.
