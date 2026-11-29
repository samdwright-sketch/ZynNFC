/* Content for the Captain Bluebear companion (a gift for Nicola).

   Everything named here (Bluebear, Zamonia, every creature, place and joke)
   is Walter Moers' invention, from his novel "Die 13½ Leben des Käpt'n
   Blaubär" (Eichborn, 1999), translated into English by John Brownjohn as
   "The 13½ Lives of Captain Bluebear" (Secker & Warburg, 2000). The
   summaries are ours, written for a reader; nothing is quoted at length.

   Spoilers: every entry has `life`, the life in which the reader first meets
   it (0 = safe before page one). `later` holds extra paragraphs that only
   unlock at a later life. 13.5 is the final half-life. */
window.BB = (function () {
  const LIVES = [
    { n: 0, title: 'Not started yet', blurb: 'Only the spoiler-free basics.' },
    { n: 1, title: 'Life among the Minipirates', blurb: 'A walnut shell, a whirlpool, and very small pirates.' },
    { n: 2, title: 'Life with the Hobgoblins', blurb: 'Crying for an audience on a gloomy island.' },
    { n: 3, title: 'Life on the run', blurb: 'Adrift: talking waves, a huge ship, a huge whale.' },
    { n: 4, title: 'Life on Gourmet Island', blurb: 'Paradise, with suspiciously good catering.' },
    { n: 5, title: 'Life as a navigator', blurb: 'Rescue flights with a short-sighted pterodactyl.' },
    { n: 6, title: 'Life at the Nocturnal Academy', blurb: 'School, seven brains, and a cave labyrinth.' },
    { n: 7, title: 'Life in the Great Forest', blurb: 'Love at first sight. Nothing could go wrong.' },
    { n: 8, title: 'Life in the 2364th Dimension', blurb: 'A short trip through a hole in reality.' },
    { n: 9, title: 'Life in the Demerara Desert', blurb: 'Sugar sand, nomads, and a city that isn’t there.' },
    { n: 10, title: 'Life in the Tornado City', blurb: 'Very old, very windy.' },
    { n: 11, title: 'Life in the Bollogg’s head', blurb: 'Lost inside a sleeping giant’s skull.' },
    { n: 12, title: 'Life in Atlantis', blurb: 'The capital, and its most respected liars.' },
    { n: 13, title: 'Life aboard the Moloch', blurb: 'The big ship, at last.' },
    { n: 13.5, title: 'The half-life', blurb: 'The end (for now).' },
  ];

  // Encyclopedia: creatures, people and phenomena, in the spirit of the
  // excerpts Moers writes for Professor Nightingale's Encyclopedia.
  const ENCYCLOPEDIA = [
    { id: 'bluebear', name: 'Captain Bluebear', kind: 'Chromobear', life: 0,
      text: 'A human-sized bear with blue fur and the narrator of the book. Bluebears have 27 lives (three times a cat’s); this book covers the first thirteen and a half, each a chapter of its own. He tells it all himself, and is not always modest about it.',
      later: [
        { life: 3, text: 'He gets his name, and his first words, from a pair of talking waves.' },
        { life: 13, text: 'For twelve lives he never knows where he came from. The answer is the Moloch. He is a Chromobear, and the bluebear couple who threw their newborn overboard to spare him a life of slavery were very likely his parents.' },
      ] },
    { id: 'minipirates', name: 'Minipirates', kind: 'Seafaring folk', life: 1,
      text: 'Tiny, fearless buccaneers who fish a baby bear in a walnut shell out of the sea and keep him as a good-luck charm. They raise him on seaweed and water and teach him waves, sailing and knots. He ends up tying better knots than most of them.',
      later: [{ life: 2, text: 'After five years he is so big he threatens to sink their ship, and they regretfully maroon him on an island.' }] },
    { id: 'hobgoblins', name: 'Hobgoblins', kind: 'Semi-ghostly invertebrates', life: 2,
      text: 'Shifty half-ghosts that live in the dark forest of their island and feed on emotions. They discover that Bluebear is spectacularly good at crying and make him a nightly star act. He grows more and more like them, and eventually he is ashamed of it.' },
    { id: 'billows', name: 'Babbling Billows', kind: 'Talking waves', life: 3,
      text: 'A pair of chatty waves that find Bluebear adrift. They teach him to speak (their way) and give him the name he keeps for life.' },
    { id: 'moloch', name: 'The SS Moloch', kind: 'Ship', life: 3,
      text: 'The biggest ship in the world, a black iron mountain that roams the Zamonian seas. Bluebear can’t reach it, but a voice in his head keeps inviting him aboard.',
      later: [
        { life: 12, text: 'It is a slave ship. Volzotan Smyke tries to sell Bluebear to it.' },
        { life: 13, text: 'Its captain is the Zamonium, and its sooty, black-furred slaves turn out to be Chromobears, Bluebear’s own species.' },
      ] },
    { id: 'rex', name: 'Tyrannomobyus Rex', kind: 'Gargantuan whale', life: 3,
      text: 'A black, one-eyed whale with a hide full of old harpoons. Bluebear starts pulling them out to build a raft, gets absorbed in the job, and throws them away instead. The grateful whale drops him near an island.' },
    { id: 'gourmet', name: 'Gourmet Island', kind: 'Island', life: 4,
      text: 'A paradise where delicious food grows in place of plants, the lakes are made of nice things, and every animal gets along. Bluebear names it after himself and eats until he can barely walk.',
      later: [{ life: 5, text: 'It is a giant carnivorous plant. It fattens visitors up and eats them once they weigh about 300 pounds. Bluebear is seconds away from being dinner.' }] },
    { id: 'mac', name: 'Deus X. Machina (“Mac”)', kind: 'Pterodactyl, Roving Reptilian Rescuer', life: 4,
      text: 'A pterodactyl whose job is saving adventurers at the very last moment before death (his name is a joke on the deus ex machina of old plays). He is badly short-sighted.',
      later: [
        { life: 5, text: 'Bluebear becomes his navigator for a year of daring rescues, until Mac retires and drops him at the Nocturnal Academy, whose headmaster owes Mac a favour.' },
        { life: 13, text: 'He comes back with an army of Rescuers and a new pair of large glasses.' },
      ] },
    { id: 'bollogg', name: 'Bollogg', kind: 'Cyclops', life: 5,
      text: 'A one-eyed giant somewhere between 50 feet and two miles tall. Bolloggs can survive without their heads, which they sometimes leave lying around. Bluebear and Mac rescue a farm of Wolperting whelps from one.',
      later: [{ life: 11, text: 'Bluebear spends a whole life inside a discarded Megabollogg head, which is asleep and has to keep dreaming.' }] },
    { id: 'wolperting', name: 'Wolpertings', kind: 'Horned dog-folk', life: 5,
      text: 'Creatures like dogs with small horns, borrowed from the Wolpertinger of Bavarian folklore. Bluebear and Mac rescue a farm of their whelps from a Bollogg.',
      later: [{ life: 12, text: 'One of those whelps, Rumo, grows up to be Bluebear’s guard in Atlantis and repays the favour. Moers later gave him his own book, Rumo & His Miraculous Adventures.' }] },
    { id: 'nightingale', name: 'Professor Abdullah Nightingale', kind: 'Nocturnomath', life: 6,
      text: 'Headmaster of the Nocturnal Academy, with seven brains. Intelligence bacteria leak off him, so the closer you sit, the cleverer you get. Before Bluebear leaves, Nightingale transfers his whole Encyclopedia into the bear’s head, which is why entries from it keep turning up in the book.',
      later: [{ life: 13, text: 'He comes back riding a cloud of domesticated darkness and reluctantly admits that he created the Zamonium.' }] },
    { id: 'qwerty', name: 'Qwerty Uiop', kind: 'Gelatine prince from the 2364th Dimension', life: 6,
      text: 'A jelly-like fellow student who fell into Zamonia through a Dimensional Hiatus. His name is the top row of a keyboard.',
      later: [
        { life: 8, text: 'Bluebear lands in Qwerty’s home dimension in the past and starts the chain of events that sent Qwerty into Zamonia in the first place.' },
        { life: 13, text: 'He rises out of the Malmstrom on a flying carpet just in time to save Bluebear.' },
      ] },
    { id: 'fredda', name: 'Fredda', kind: 'Alpine Imp', life: 6,
      text: 'A very hairy fellow student at the Academy who has a crush on Bluebear.',
      later: [{ life: 12, text: 'She turns up beneath Atlantis with the Invisibles, who plan to fly the city off Earth.' }] },
    { id: 'troglotroll', name: 'The Troglotroll', kind: 'Troll', life: 6,
      text: 'The most reviled and sneaky creature in Zamonia. He offers to guide Bluebear through the caves and leads him astray instead.',
      later: [
        { life: 12, text: 'He betrays Bluebear again and hands him over to the Moloch’s slavers.' },
        { life: 13, text: 'And once more: he jumps onto Mac’s back in place of Bluebear.' },
      ] },
    { id: 'spiderwitch', name: 'The Spiderwitch', kind: 'Giant spider', life: 7,
      text: 'The reason the Great Forest is so strangely silent.',
      later: [
        { life: 8, text: 'She creates illusions to lure prey. The blue she-bear Bluebear falls for is one of them, and the house is her web. He cries his way free and runs for hours.' },
        { life: 13, text: 'Her invasion is why the Chromobears left the Great Forest. By the half-life she has starved and is gone.' },
      ] },
    { id: 'muggs', name: 'Muggs', kind: 'Desert nomads', life: 9,
      text: 'A wandering tribe with very strange laws, crossing the sugar-sand Demerara Desert in search of the legendary city of Anagrom Ataf.',
      later: [{ life: 10, text: 'Their strange laws, and their quest, were the work of Phonzotar Huxo, a madman living inside the tornado.' }] },
    { id: 'fatoms', name: 'Fatoms', kind: 'Transparent ghostly folk', life: 9,
      text: 'The see-through inhabitants of the mirage city. They are who you become when the place you live in turns into a mirage.' },
    { id: '1600h', name: '1600H', kind: 'A Bad Idea', life: 11,
      text: 'A living (bad) idea inside the Bollogg’s head. He saves Bluebear from drowning in earwax and suggests a career in dream composing.' },
    { id: 'insanity', name: 'Insanity', kind: 'Another idea', life: 11,
      text: 'A much worse idea, with a grudge against Bluebear.' },
    { id: 'chemluth', name: 'Chemluth Havanna', kind: 'Tobacco dwarf', life: 12,
      text: 'Bluebear’s best friend in Atlantis, and an incurable womaniser.',
      later: [{ life: 13, text: 'He falls for Fredda and leaves Earth with her and the Invisibles.' }] },
    { id: 'smyke', name: 'Volzotan Smyke', kind: 'Shark grub', life: 12,
      text: 'Bluebear’s boss in the lying business. When Bluebear refuses to throw his biggest fight, Smyke tries to sell him to the Moloch. (He returns in later Zamonia novels.)' },
    { id: 'huxo', name: 'Phonzotar Huxo', kind: 'Madman', life: 10,
      text: 'A madman living inside the everlasting tornado.',
      later: [{ life: 11, text: 'He turns out to be behind the Muggs\u2019 strange laws and their endless search for Anagrom Ataf.' }] },
    { id: 'fakhir', name: 'Nussram Fakhir', kind: 'Congladiator', life: 12,
      text: 'A legend of the Atlantean lying arena and a former King of Lies, who challenges Bluebear to a 99-round Duel of Lies.' },
    { id: 'zamonium', name: 'THE Zamonium', kind: 'Element', life: 13,
      text: 'The only thinking element, and the captain of the Moloch. Nightingale fights it in a war of thoughts.' },
    { id: 'chromobears', name: 'Chromobears', kind: 'Bluebear’s species', life: 13,
      text: 'Bears whose fur comes in every colour. Moloch soot made the slaves look black until it washed off. They once lived in the Great Forest, fled to the coasts from the Spiderwitch, and were enslaved by the Zamonium. In the end they go home to the forest.' },
    { id: 'avriel', name: 'Avriel', kind: 'Chromobear', life: 13.5,
      text: 'A real blue she-bear, identical to the illusion from the Great Forest. Bluebear spends his half-life with her, and hints that more adventures are coming.' },
  ];

  // Glossary: words, objects and odd phenomena.
  const GLOSSARY = [
    { term: 'Zamonia', life: 0, def: 'Moers’ lost continent, set on Earth long before it sank beneath the waves. Later Zamonia novels (The City of Dreaming Books, Rumo, Ensel and Krete…) take place there too.' },
    { term: '27 lives', life: 0, def: 'A bluebear’s allowance: three times a cat’s nine.' },
    { term: 'The Encyclopedia', life: 0, def: 'Short for The Encyclopedia of Marvels, Life Forms and Other Phenomena of Zamonia and its Environs, by Professor Abdullah Nightingale. Excerpts interrupt the story whenever something needs explaining.' },
    { term: 'Malmstrom', life: 1, def: 'A gigantic whirlpool in the north Zamonian Sea that every sailor avoids. Bluebear is drifting towards it in a walnut shell when the Minipirates find him.' },
    { term: 'Walnut shell', life: 1, def: 'Bluebear’s first boat.' },
    { term: 'Seaweed', life: 1, def: 'Breakfast, lunch and dinner for five years with the Minipirates.' },
    { term: 'Raft', life: 2, def: 'How Bluebear quits the Hobgoblins: he builds one in secret and sails off.' },
    { term: 'Harpoons', life: 3, def: 'Stuck in the Tyrannomobyus Rex. Pulling them out turns an enemy into a ride.' },
    { term: 'Roving Reptilian Rescuers', life: 4, def: 'Pterodactyls who save people at the last possible moment. Few are left.' },
    { term: 'Demon Range', life: 5, def: 'Mountains a man throws himself off, only for Bluebear and Mac to catch him.', later: [{ life: 10, text: 'Bluebear meets him again in the Tornado City.' }] },
    { term: 'Intelligence bacteria', life: 6, def: 'They spread from a Nocturnomath’s brains. Sit closer, get smarter.' },
    { term: 'Nocturnomath', life: 6, def: 'Professor Nightingale’s species. He has seven brains.' },
    { term: 'Dimensional Hiatus', life: 6, def: 'A hole between dimensions. Fall in and you come out somewhere else, possibly somewhen else.', later: [{ life: 13, text: 'The Malmstrom is one too.' }] },
    { term: 'Mountain Maggot', life: 6, def: 'A gleaming worm made of steel that helps Bluebear out of the cave labyrinth.' },
    { term: 'Marathon fever', life: 7, def: 'The air of the Great Forest makes a runner hallucinate that he is the fastest creature alive. Until it wears off.' },
    { term: 'The 2364th Dimension', life: 8, def: 'Qwerty Uiop’s home, populated by gelatine royalty.' },
    { term: 'Sugar sand', life: 9, def: 'What the Demerara Desert is made of. Melt it and you get molten sugar, handy for trapping a mirage.' },
    { term: 'Anagrom Ataf', life: 9, def: 'The mirage city the Muggs chase. Read it backwards.' },
    { term: 'esidaraP s’looF', life: 9, def: 'A city that does not exist, which is exactly where Bluebear sends the Muggs next. Read it backwards too.' },
    { term: 'Tornado Stop', life: 9, def: 'Or was it a Tornado Warning? Bluebear guesses wrong.' },
    { term: 'Tornado City', life: 10, def: 'A town inside an everlasting tornado. Going in ages you about eighty years. Gold is worthless there; food is not.', later: [{ life: 11, text: 'The tornado stops for one minute a year. The old men count down, dig through the wall, and grow younger on the way out.' }] },
    { term: 'Dream organ', life: 11, def: 'An instrument in the Bollogg’s head that plays its dreams. Bluebear takes a job as dream composer.' },
    { term: 'Lake of Oblivion', life: 11, def: 'A pool of liquid forgetfulness that erases anything thrown into it.' },
    { term: 'Atlantis', life: 5, def: 'Zamonia’s capital. Bluebear flies over it with Mac and swears to visit.', later: [{ life: 13, text: 'The Invisibles fly the whole city off Earth before Zamonia sinks.' }, { life: 13.5, text: 'Now and then Bluebear still sees its lights zig-zagging across the sky.' }] },
    { term: 'Congladiator', life: 12, def: 'A professional liar in the Megathon arena. The King of Lies defends his title against challengers telling tall tales; the audience picks the winner.' },
    { term: 'Duel of Lies', life: 12, def: 'Bluebear against the legend Nussram Fakhir: ninety-nine rounds.' },
    { term: 'The Invisibles', life: 12, def: 'Creatures from another planet who really are invisible.' },
    { term: 'Domesticated darkness', life: 13, def: 'Nightingale’s tame black cloud. Good for travel; also good for disposing of an element.' },
  ];

  // Map places. x,y on the 1400 x 1000 map drawn in map.js. Positions are
  // approximate, following the regions the Zamonia wiki gives and the layout
  // of Moers' own maps (his "Charta Zamonia" and "Zamonia in relation to the
  // world"). No chapter numbers here: the map is spoiler-light by design.
  // `book` credits the Moers novel a place comes from; `link` opens an entry.
  const BB = 'The 13½ Lives of Captain Bluebear';
  const PLACES = [
    // Seas, whirlpools, things that float
    { id: 'malmstrom', name: 'The Malmstrom', kind: 'Whirlpool', region: 'Seas', x: 1010, y: 80, book: BB, link: 'g:Malmstrom', text: 'A gigantic whirlpool in the north Zamonian Sea that every sailor gives a very wide berth.' },
    { id: 'minis', name: 'Minipirate waters', kind: 'Open sea', region: 'Seas', x: 760, y: 70, book: BB, link: 'e:minipirates', text: 'Where the smallest pirates in the world sail the biggest waves.' },
    { id: 'icebergs', name: 'The frozen north', kind: 'Climate', region: 'Seas', x: 420, y: 70, book: 'Moers’ maps', text: 'Icebergs drift off the cold northern coast on Moers’ own map of Zamonia.' },
    { id: 'molochsea', name: 'SS Moloch', kind: 'Vessel', region: 'Seas', x: 1300, y: 95, book: BB, link: 'e:moloch', text: 'The biggest ship in the world, a black iron mountain that never seems to stop sailing.' },
    { id: 'hobgoblin', name: 'Hobgoblin Island', kind: 'Island', region: 'Seas', x: 90, y: 560, book: BB, link: 'e:hobgoblins', text: 'A gloomy wooded island whose half-ghostly locals feed on feelings.' },
    { id: 'rex', name: 'Whale water', kind: 'Open sea', region: 'Seas', x: 130, y: 780, book: BB, link: 'e:rex', text: 'Home waters of the one-eyed Tyrannomobyus Rex, the gargantuan whale.' },
    { id: 'gourmet', name: 'Gourmet Island', kind: 'Island (?)', region: 'Seas', x: 330, y: 920, book: BB, link: 'e:gourmet', text: 'The best food in the world grows here. Visitors find it very hard to leave.' },
    { id: 'roaming', name: 'Roaming Rock', kind: 'Drifting island', region: 'Seas', x: 760, y: 930, book: 'Rumo & His Miraculous Adventures', text: 'A lump of volcanic rock that floated up from the sea floor and drifts with the currents, home to the one-eyed, very hungry Demonocles. Position: wherever the sea takes it.' },
    // North
    { id: 'murkholm', name: 'Murkholm', kind: 'City (Ornia)', region: 'North', x: 420, y: 215, book: 'Rumo & His Miraculous Adventures', text: 'A northern city wrapped in a living fog, built directly on top of the Netherworld.' },
    { id: 'hel', name: 'Hel (beneath)', kind: 'Netherworld capital', region: 'North', x: 420, y: 300, book: 'Rumo & His Miraculous Adventures', text: 'Far underground lies the Netherworld, and its capital Hel, a city of Hellings and metalwork. Murkholm is the easiest way down.' },
    { id: 'academy', name: 'Gloomberg Mountains', kind: 'Mountain range', region: 'North', x: 610, y: 255, book: BB, link: 'e:nightingale', text: 'Dark peaks riddled with caves. Professor Nightingale’s Nocturnal Academy sits here; classes are held at night.' },
    { id: 'forest', name: 'The Great Forest', kind: 'Forest', region: 'North', x: 840, y: 255, book: BB, link: 'e:spiderwitch', text: 'Everyone avoids it on principle, according to Nightingale’s Encyclopedia. It is very green and very, very quiet.' },
    // West
    { id: 'lindworm', name: 'Lindworm Castle & Loch Loch', kind: 'Mountain fortress & lake', region: 'West', x: 245, y: 370, book: 'The City of Dreaming Books', text: 'A hollowed-out iron-ore mountain, home of the Lindworms (literary dragons), beside the lake they came out of.' },
    { id: 'bookholm', name: 'Bookholm', kind: 'City', region: 'West', x: 330, y: 505, book: 'The City of Dreaming Books', text: 'The City of Dreaming Books: a sprawling book-trade city built over catacombs full of ancient books.' },
    { id: 'hiatus', name: 'A Dimensional Hiatus', kind: 'Phenomenon', region: 'West', x: 470, y: 400, book: BB, link: 'g:Dimensional Hiatus', text: 'A hole between dimensions. Zamonia has several; this is just one of them.' },
    { id: 'demon', name: 'Demon Range', kind: 'Mountain range', region: 'West', x: 520, y: 560, book: BB, link: 'g:Demon Range', text: 'Jagged, unfriendly peaks.' },
    // Centre
    { id: 'desert', name: 'Demerara Desert', kind: 'Sweet desert', region: 'Centre', x: 760, y: 500, book: BB, link: 'e:muggs', text: 'Central Zamonia’s desert of shell limestone, lava flour and prehistoric sugar, sculpted by the wind. Mirages are common.' },
    { id: 'tornado', name: 'The everlasting tornado', kind: 'Twister', region: 'Centre', x: 960, y: 470, book: BB, link: 'g:Tornado City', text: 'A tornado that never stops wandering the desert’s eastern edge. Do not wait at the stop.' },
    { id: 'farm', name: 'Wolperting farmland', kind: 'Farmland', region: 'Centre', x: 640, y: 660, book: BB, link: 'e:wolperting', text: 'Rolling farmland where Wolperting families raise their whelps.' },
    { id: 'ingot', name: 'Ingotville', kind: 'Moving city', region: 'Centre', x: 470, y: 690, book: 'The Alchemaster’s Apprentice', text: 'Zamonia’s ugliest, dirtiest city: all rusty iron, lead and brass, and said to be one giant machine creeping very slowly towards an unknown destination. Position: approximate, and changing.' },
    // East
    { id: 'head', name: 'The Bollogg’s head', kind: 'Landmark', region: 'East', x: 1070, y: 360, book: BB, link: 'e:bollogg', text: 'A giant’s discarded head, the size of a hill. It is asleep. Its body is out there somewhere.' },
    { id: 'atlantis', name: 'Atlantis', kind: 'Capital city', region: 'East', x: 1215, y: 250, book: BB, link: 'g:Atlantis', text: 'Zamonia’s capital, on the north-eastern tip (where Moers’ world map puts it). Famous for its professional liars.' },
    { id: 'malaisea', name: 'Malaisea', kind: 'Town (Muchwater Marshes)', region: 'East', x: 1150, y: 600, book: 'The Alchemaster’s Apprentice', text: 'A town in East Zamonia’s Muchwater Marshes where everyone is always ill, thanks to its tyrant alchemist Ghoolion.' },
    // South
    { id: 'hackonia', name: 'Hackonia & Wotan’s Cleft', kind: 'Region', region: 'South', x: 330, y: 760, book: 'Rumo (also on Bluebear’s map)', text: 'South-western land of the Hackonian Dwarves, cut off from the rest of Zamonia by a great chasm, Wotan’s Cleft. Rumo grew up here.' },
    { id: 'impic', name: 'Impic Alps', kind: 'Mountain range', region: 'South', x: 760, y: 790, book: 'Zamonia novels', link: 'e:fredda', text: 'Southern mountains, home of the Alpine Imps (very hairy, very friendly).' },
    { id: 'nairland', name: 'Nairland & Mole Hill Volcano', kind: 'Region & volcano', region: 'South', x: 1000, y: 760, book: BB, text: 'A volcano in the middle of southern Nairland that looks, from far off, like a harmless molehill. Nobody who goes there comes back.' },
  ];

  // The wider world, after Moers' sketch "Zamonia in relation to the world".
  // Lost continents (Moers' inventions) alongside the ones that survived.
  const WORLD = [
    { name: 'Zamonia', x: 330, y: 235, lost: true, home: true },
    { name: 'North America', x: 170, y: 150 }, { name: 'South America', x: 260, y: 400 },
    { name: 'Eurasia', x: 750, y: 150 }, { name: 'Africa', x: 545, y: 320 }, { name: 'Australia', x: 900, y: 430 }, { name: 'Greenland', x: 300, y: 40 },
    { name: 'Lesser Trollia', x: 430, y: 85, lost: true }, { name: 'Greater Trollia', x: 480, y: 115, lost: true },
    { name: 'Murkia', x: 400, y: 330, lost: true }, { name: 'Cataclysmia', x: 470, y: 450, lost: true },
    { name: 'Uria', x: 70, y: 380, lost: true }, { name: 'Pernia', x: 90, y: 520, lost: true },
    { name: 'Yhôll', x: 740, y: 420, lost: true }, { name: 'Zomeia', x: 620, y: 470, lost: true },
    { name: 'Fridgia', x: 900, y: 50, lost: true }, { name: 'Unland', x: 900, y: 560, lost: true }, { name: 'Antarchæa', x: 500, y: 570, lost: true },
  ];

  return { LIVES, ENCYCLOPEDIA, GLOSSARY, PLACES, WORLD };
})();
