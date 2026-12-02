'use strict';
// Liederliste aller Kreatief-Musicals für die Liedwünsche zur Musicalgala 2027 (/galas2027).
// Quellen: Großes-Recht-Liederlisten / Rata Temporis, Programmheft-Liedfolgen, Skripte (Dropbox „Kreatief Musicals“),
// zusammengestellt 02.12.2026. Interpret nur, wo eine Quelle ihn nennt; Skandal im Harem und Troja 2010 sind unvollständig.
// Format je Musical: [id, Titel, Jahr, [[Lied, Interpret], …]]
const MUSICALS = [
  ['das-album', 'Das Album', 2027, [
    ['Lebenslauf', 'Basta'], ['Schlag mich, Baby', 'Söhne Hamburgs'], ['Nein, meine Söhne geb’ ich nicht', 'Reinhard Mey'],
    ['Es ist gut, wenn du weißt, was du willst', 'Die Feisten'], ['Willst du mit mir geh’n', 'Daliah Lavi'], ['Was für eine Nacht', 'Wise Guys'],
    ['Seppl von der Post', ''], ['Durch die Stille', 'Patrick Bach'], ['Nie genug', 'Christina Stürmer'], ['Ich bring dich ganz groß raus', 'Die Prinzen'],
    ['Liebe ist scheiße', 'Basta'], ['Wackelkontakt', 'Oimara'], ['Du hast den Farbfilm vergessen', 'Nina Hagen'], ['Erzähl mir die Geschichte', 'Wise Guys'],
    ['Du kannst mich sehen', 'Senta'], ['Das ist kreativ', 'Toni Komisch & El Mago Masin'], ['Jean Jacques, Jean Claude und Jerome', 'Die Feisten'],
    ['Augen zu', 'AnNa R. & Henning Wehland'], ['Hört bitte auf zu singen', 'Basta'], ['Alleinunterhalter', 'Basta'], ['Plan A', 'Johannes Oerding'],
    ['Chocolate Chip Cookies', 'Wise Guys'], ['Wachstum', 'Maybebop'], ['Zwei Welten', 'Wise Guys'], ['Mehr davon', 'Lotte'], ['Hundert Leben', 'Johannes Oerding']]],
  ['festgefahren', 'FESTgefahren', 2026, [
    ['Bald sind Ferien', 'Patrick Bach & Martin Renner'], ['Leichtes Gepäck', 'Silbermond'], ['Ordnungssystem', 'Die Feisten'], ['New York, Rio, Gütersloh', 'Basta'],
    ['Man sollte niemals Zebras schleifen', 'Mike Krüger'], ['Der Vogelfänger bin ich ja', 'Bodo Wartke'], ['Ode an die Heimat', 'Maybebop'],
    ['Wenn die Kälte kommt', 'Santiano'], ['Lagerfeuerliedliedlied', 'SpongeBob'], ['Maskenball', 'ScheinFrei'], ['Schau doch mal wie schön', 'Maybebop'],
    ['The Frogs Are Coming', 'EAV'], ['Träum vom Meer', 'Wise Guys'], ['Liegen ist Frieden', 'Elen'], ['Gut für die Hyäne', 'Maybebop'],
    ['Farben sind für alle da', 'Senta'], ['Verkaufskanäle', 'Die Feisten'], ['Vom Schlaraffenland', 'Maybebop'], ['Showtime', 'Wise Guys'],
    ['Meine Deutschlehrerin', 'Wise Guys'], ['Alles nur geklaut', 'Die Prinzen'], ['Zeugnistag', 'Reinhard Mey'], ['Keine Angst', 'Silbermond'],
    ['ChaChaCha auf’m Dach', 'Wise Guys'], ['Lass die Musik an', 'Madsen']]],
  ['tina-zieht-an', 'Tina zieht an', 2025, [
    ['Alle rennen', 'Reinhard Mey'], ['Barfuß oder Lackschuh', 'Harald Juhnke'], ['Influencer', 'Maybebop'], ['Flower-Power-Kleid', 'Wencke Myhre'],
    ['Fünf Sterne', 'William Wahl'], ['A Banda (Zwei Apfelsinen im Haar)', 'France Gall'], ['Mädchen auf dem Trampolin', 'Friedrich Rau'],
    ['Ich hab’n Lauf', 'Alte Bekannte'], ['Du bist dran', 'Wise Guys'], ['Reggaeton im Altersheim', 'Basta'], ['Du schnarchst', 'Die Feisten'],
    ['Kranke Männer', 'Basta'], ['Vater', 'Phrasenmäher'], ['Hoch', 'Tim Bendzko'], ['Der Dumme', 'PUR'], ['Schwerelos', 'Stefan Gwildis'],
    ['Kann es sein, dass du dumm bist?', 'Das Lumpenpack'], ['Au revoir', 'Mark Forster'], ['Das Leben ist kein Wandtattoo', 'Basta'],
    ['Wünsche', 'Carolin No'], ['Älter', 'Basta'], ['Verinnerung', 'Maybebop'], ['Irgendwas bleibt', 'Silbermond'], ['Solang es geht', 'Friedrich Rau'],
    ['Bunte Socken', 'Alte Bekannte'], ['Zeit und Stress', 'Martin Renner & Patrick Bach']]],
  ['der-durchbruch', 'Der Durchbruch', 2024, [
    ['Küss die Hand, Herr Kerkermeister', 'EAV'], ['Das Leben wischt dir den A*** nicht ab', 'Maybebop'], ['Dürfen darf man alles', 'Die Prinzen'],
    ['Das darf man nicht', 'Maybebop'], ['Gänseblümchen', 'Die Feisten'], ['Hamlet', 'Wise Guys'], ['Ein kleines bisschen Hass', 'Basta'],
    ['Nacht voll Schatten', 'Juliane Werding'], ['Mein Handy weiß es', 'Maybebop'], ['Wenn du nicht da bist', 'Ina Müller'], ['Nicht artgerecht', 'Roger Cicero'],
    ['Ich hab Unrecht, du hast recht', ''], ['Sowieso', 'Mark Forster'], ['Frei wie der Wind', 'Santiano'], ['Zeit, dass sich was dreht', 'Herbert Grönemeyer'],
    ['Reeperbahn Finale', 'Heiße Ecke'], ['Santa Fu', 'Johannes Oerding'], ['Bratislava Lover', 'Basta'], ['Frauen regier’n die Welt', 'Roger Cicero'],
    ['Schwesterherz', 'Vera Klima'], ['Guter Tag', 'Sasha'], ['Antidepressivum', 'Wise Guys'], ['Das Spiel', 'Annett Louisan'], ['Radio', 'Wise Guys'],
    ['Jailhouse Rock', 'Blues Brothers']]],
  ['darf-ich-bitten', 'Darf ich bitten', 2023, [
    ['Lampenfieber', 'Gitte Haenning'], ['Michaela', 'Bata Illic'], ['Tanz mit mir', 'Santiano & Faun'], ['Nicht mein Zirkus', 'Alte Bekannte'],
    ['Kein Mann für eine Frau', 'Roger Cicero'], ['Zeig mir wie du tanzt', 'Frida Gold'], ['Algorhythmus', 'Maybebop'], ['Anekdotenbehindert', 'Basta'],
    ['Alles was du willst', 'Nura'], ['36 Grad', '2Raumwohnung'], ['Ja, Schatz!', 'Bodo Wartke'], ['Ich bin die', 'Ina Müller'],
    ['Achtung! Ich will tanzen', 'Wise Guys'], ['Hamma!', 'Culcha Candela'], ['Alles brennt', 'Johannes Oerding'], ['Dann geh doch', 'Howard Carpendale'],
    ['Gabi und Klaus', 'Die Prinzen'], ['Tanz alles, was du hast', 'Maybebop'], ['Deine Stärken', 'Silly'], ['Boomerang', 'Blümchen'],
    ['Fuck Baby I’m in love', 'Lotte'], ['Liebe zu dritt', 'Stereo Total'], ['Darf ich bitten', 'Revolverheld']]],
  ['tierisch-gut-drauf', 'Tierisch. Gut. Drauf.', 2022, [
    ['Popstar', 'EAV'], ['Stadtaffe', 'Peter Fox'], ['Sie sieht mich nicht', 'Xavier Naidoo'], ['7000 Rinder', 'Peter Hinnen'],
    ['Ich lass für dich das Licht an', 'Revolverheld'], ['Choco Latte Chai', 'Basta'], ['Kompliziert', 'Namika'], ['A Rindvieh', 'Traditional'],
    ['Ich wünsch mir ’ne kleine Miezekatze', 'Loriot / Wum'], ['Wild Thing', 'The Troggs'], ['Das fremde Wesen', 'Wise Guys'], ['Wer ist der Typ', 'Die Prinzen'],
    ['Geiles Leben', 'Glasperlenspiel'], ['Der Bär groovt', 'Wise Guys'], ['Ab und zu ein paar Geigen', 'Maybebop'], ['Alles auf Null', 'Anna Depenbusch'],
    ['Kuscheln, Sex und Händchenhalten', 'Maybebop'], ['Die Schlange', 'Gitte Haenning'], ['Deine Mudder', 'Deine Freunde'], ['No Milk Today', 'Herman’s Hermits'],
    ['Flaminco', 'Basta'], ['Die Bremer Stadtmusikanten', 'Lonzo'], ['Chica Tropicana', 'Basta'], ['Wie sieht die Zukunft aus', 'Heiße Ecke'],
    ['Zusammen', 'Die Fantastischen Vier feat. Clueso'], ['Ganz oben', 'Die Prinzen']]],
  ['es-war-ein-mahl', 'Es war ein Mahl in Neckarsulm', 2021, [
    ['Morgenstimmung (Peer Gynt)', 'Grieg'], ['Schönen guten Morgen', 'Wise Guys'], ['Männer muss man loben', 'Barbara Schöneberger'],
    ['Meine heiße Liebe', 'Wise Guys'], ['Früh-Stück', 'Gebrüder Blattschuss'], ['Früher', 'Wise Guys'], ['Kaffeebud', 'Bläck Fööss'],
    ['Fröhliche Veganer', 'Willy Astor'], ['Schöne neue Welt', 'Culcha Candela'], ['NSU Quickly-Song', 'Fizett Terzett'],
    ['Linsenersatzgericht (Bel Ami)', 'Herrn Stumpfes Zieh & Zupf Kapelle'], ['Ich würd’ lügen', 'Kayef'], ['Ich fahr’ so gerne Rad', 'Peter Petrel'],
    ['Das Beste für’s Kind', 'Maybebop'], ['Wenn sie tanzt', 'Wise Guys'], ['Ibrahim', 'EAV'], ['Im schönsten Wiesengrunde', 'Volkslied'],
    ['Für nichts auf dieser Welt', 'Roger Cicero'], ['Über sieben Brücken musst du geh’n', 'Peter Maffay'], ['Blumen für die Damen', 'Nina Hagen'],
    ['Bevor ich bei dir war', 'Basta'], ['Es macht Spaß, auch mal nett zu sein', 'Alte Bekannte'], ['Chöre', 'Mark Forster'],
    ['Eine Sprache', 'Parallel feat. Cassandra Steen']]],
  ['romeo-im-fundbuero', 'Romeo im Fundbüro', 2019, [
    ['Die Bahn kommt', 'Wise Guys'], ['Guten Morgen', 'Basta'], ['Ich geh noch zur Schule', 'Manuela'], ['Putzfrau', 'Basta'],
    ['Schlag nach bei Shakespeare', 'Kiss me Kate'], ['Tunnel', 'Die Fantastischen Vier'], ['Ein Jahr (Es geht voran)', 'Fehlfarben'],
    ['Esst mehr Insekten', 'Maybebop'], ['Heute hau’n wir auf die Pauke', 'Tony Marshall'], ['Bombe', 'Die Prinzen'],
    ['Hab’n Sie nicht ’ne Braut für mich', 'Bully Buhlan'], ['Polonäse Blankenese', 'Gottlieb Wendehals'], ['Der schwarze Koffer', 'Ralf Bendix'],
    ['Geld ist schön', 'Die Prinzen'], ['Ein dickes Ding', 'Wise Guys'], ['So bin ich ohne dich', 'Maybebop'], ['Etwas ist geschehen', 'Gitte'],
    ['Geld oder Leben', 'EAV'], ['Stenka Rasin', ''], ['Kein Bock', 'Eure Mütter'], ['Wenn der Vorhang fällt', 'Daliah Lavi'],
    ['Alles anders', 'Revolverheld'], ['Bodo mit dem Bagger', 'Mike Krüger'], ['Wir beide sind nicht Romeo und Julia', 'Peggy March'],
    ['Alles hat ein Ende, nur die Wurst hat zwei', 'Stephan Remmler'], ['Rette mich', 'Nena']]],
  ['nichts-ist-wilder-als-der-westen', 'Nichts ist wilder als der Westen', 2018, [
    ['Die Geschichte', 'EAV'], ['Da sprach der alte Häuptling der Indianer', 'Tom Astor'], ['Spirit of the Hawk', 'Rednex'], ['Zuhause', 'Adel Tawil'],
    ['Half Breed', 'Cher'], ['I wenn i Geld gnuag hätt’', 'Traditional'], ['Straight to Hell', 'Rage'], ['Die Sterne stehen gut', 'Heiße Ecke'],
    ['Fleisch', 'Basta'], ['Das Leben ist ein Würfelspiel', 'Peter Maffay'], ['Deine ersten Fritten', 'Heiße Ecke'], ['Ich bin die fesche Lola', ''],
    ['Peggy Sue', 'Buddy Holly'], ['Zieh den Kopf aus der Schlinge, Bruder John', 'Udo Jürgens'], ['Babysitter-Boogie', 'Ralf Bendix'],
    ['Mona Mu', 'Maybebop'], ['Zieh die Schuh aus', 'Roger Cicero'], ['Baby, du siehst gut aus', 'Bakkushan'], ['Glitzer', 'Barbara Schöneberger'],
    ['Tom Dooley', 'Nielsen Brothers'], ['Johnnys Klage', 'Martin Renner'], ['Sonne und Regen', 'Basta'], ['Oh Jonny', 'Jan Delay'],
    ['Ich will ’nen Cowboy als Mann', 'Vanessa Neigert']]],
  ['irgendwas-mit-schiff-und-meer', 'Irgendwas mit Schiff und Meer', 2016, [
    ['Guten Abend, gut’ Nacht', 'Brahms'], ['Ich will jetzt gleich König sein', 'König der Löwen'], ['Willkommen', 'Cabaret'],
    ['Sonderzug nach Pankow', 'Udo Lindenberg'], ['Disco, Disco, Party, Party', 'Sarsam & Bernhuber'], ['Wieder hier', 'Westernhagen'],
    ['Nie wieder Ti Amo', 'Heiße Ecke'], ['Ich und Luzifer', 'Hair'], ['SOS', 'ABBA'], ['Der Dumme', 'PUR'], ['Andrea', 'Bodo Wartke'],
    ['Die Piraten', 'Dän & Eddi'], ['Ich will keine Schokolade', 'Trude Herr'], ['Der Neue', 'Basta'], ['Einmal um die Welt', 'Cro'],
    ['Mäckie-Boogie', 'Rita Paul & Bully Buhlan'], ['Unter dem Meer', 'Arielle'], ['Mama halt doch mal das Maul', 'Heiße Ecke'],
    ['Wenn du denkst, du denkst', 'Juliane Werding'], ['Der Seemann', 'Wise Guys'], ['Faß das nicht an', 'Tabaluga'], ['Gegen die Strömung', 'Udo Lindenberg'],
    ['Ein Herz kann man nicht reparier’n', 'Udo Lindenberg'], ['Weit übers Meer', 'Veronika Fischer'], ['Aloha Heja He', 'Achim Reichel'],
    ['Ja, Schatz!', 'Bodo Wartke'], ['Suleimann', 'Die Prinzen'], ['Heidewitzka, Herr Kapitän', 'Willi Millowitsch'],
    ['Das kann doch einen Seemann nicht erschüttern', 'Guildo Horn'], ['15 Mann auf des toten Manns Kiste', 'Traditional'],
    ['What shall we do with the drunken sailor', 'Traditional']]],
  ['robert-k', 'Robert K.', 2015, [
    ['Aber bitte mit Sahne', ''], ['Ohne Krimi geht die Mimi nie ins Bett', ''], ['The Rose', ''], ['Ich will alles', ''],
    ['Wo ist denn mein Mann geblieben', ''], ['Gekommen um zu bleiben', ''], ['Günther will noch eine Wurst', ''], ['Der Nippel', ''],
    ['Hier kommt Kurt', ''], ['In München steht ein Hofbräuhaus', ''], ['Skandal im Sperrbezirk', ''], ['Ich bin der Martin, ne', 'Dieter Krebs'],
    ['So ein Mann, so ein Mann', ''], ['Ich wär so gerne Millionär', ''], ['Alles neu', ''], ['Whatever', ''], ['Wir wollen doch nur Freunde sein', ''],
    ['Kriminal-Tango', ''], ['Der Kommissar', '']]],
  ['troja-2', 'Troja 2', 2014, [
    ['Troja, Troja (auf „Bora Bora“)', ''], ['Beiß nicht gleich in jeden Apfel', 'Wencke Myhre'], ['Helena (auf „Anuschka“)', ''],
    ['Ein Schiff wird kommen', 'Nana Mouskouri'], ['M&F', 'Die Ärzte'], ['Aber dich gibt’s nur einmal für mich', 'Die Flippers'],
    ['Was soll das', 'Herbert Grönemeyer'], ['Weiße Rosen aus Athen', 'Nana Mouskouri'], ['Vielen Dank für die Blumen', 'Udo Jürgens'],
    ['Schwer mit den Schätzen des Orients beladen', ''], ['Griechischer Wein', 'Udo Jürgens'], ['Weit, weit weg', ''], ['Down by the Riverside', 'Gospel'],
    ['Ein genialer Plan (auf „Ba-Ba-Banküberfall“)', ''], ['Immer wieder sonntags', 'Cindy & Bert'], ['Dass es dir leid tut', 'PUR']]],
  ['aschenputtel', 'Aschenputtel und das doppelte Ottchen', 2014, [
    ['Cinderella', 'EAV'], ['Ich lebe', 'Christina Stürmer'], ['Mercedes Benz', ''], ['Rag Doll', ''], ['Eis im September', 'Peter Maffay'],
    ['Schmach und Schande (Shame and Scandal in the Family)', 'Shawn Elliott'], ['Pflaster', 'Ich + Ich'], ['Die da!?!', 'Die Fantastischen Vier'],
    ['Ich steh’ an der Bar', 'Gus Backus'], ['Applaus, Applaus', 'Sportfreunde Stiller'], ['Stark', 'Ich + Ich'], ['Männer sind Schweine', 'Die Ärzte'],
    ['Irgendwo auf der Welt', ''], ['O Anna Scheufele', 'Werner Veidt'], ['Im schönsten Wiesengrunde (Volkslied + Rap)', ''],
    ['Goethe war gut', 'Rudi Carrell'], ['Herzklopfen', 'Spider Murphy Gang'], ['Oh Susanna', 'Traditional'], ['Ich hab’ geträumt von dir', 'Matthias Reim'],
    ['Das ganze Leben ist ein Quiz', 'Hape Kerkeling']]],
  ['heisse-naechte-in-palermo', 'Heiße Nächte in Palermo', 2013, [
    ['Abendstille überall', 'Kanon'], ['Wanderlied einer Hausfrau', 'Edith Schollwer'], ['Nur noch kurz die Welt retten', 'Tim Bendzko'],
    ['Volare', 'Gipsy Kings'], ['Pizza Wundaba', 'Höhner'], ['Chianti-Lied', 'René Kollo'], ['Einmal möchte ich ein Böser sein', 'EAV'],
    ['Engel', 'Rammstein'], ['Alles was du kannst (das kann ich viel besser)', 'Wencke Myhre'], ['(Du musst ein) Schwein sein', 'Die Prinzen'],
    ['Mama', 'Heintje'], ['Wumba-Tumba Schokoladeneisverkäufer', 'Bill Ramsey'], ['Lollipop', 'The Chordettes'], ['She Loves You', 'The Beatles'],
    ['Buona Sera Signorina', 'Adriano Celentano'], ['Capri-Fischer', ''], ['Marina', 'Rocco Granata'], ['With a Little Help From My Friends', 'The Beatles'],
    ['Heiße Nächte in Palermo', 'EAV']]],
  ['skandal-im-harem', 'Skandal im Harem', 2012, [
    ['Geh’n wie ein Ägypter', ''], ['Guildo hat euch lieb', ''], ['Ein Loch ist im Eimer', 'Traditional'],
    ['Im Harem sitzen heulend die Eunuchen', ''], ['Simarik', 'Tarkan']]],
  ['schneewittchen', 'Schneewittchen', 2011, [
    ['Hurra, hurra, die Schule brennt', ''], ['Weil ich ein Mädchen bin', ''], ['Ich schau mich an', ''], ['Reggae di uf', ''],
    ['Marmor, Stein und Eisen bricht', ''], ['Ich schieß den Hirsch', ''], ['Es war einmal ein Jäger', ''], ['Bruttosozialprodukt', ''],
    ['Mein kleiner grüner Kaktus', ''], ['Big Spender', ''], ['Wochenend und Sonnenschein', ''], ['Disco-Mix mit Ententanz', ''],
    ['Der Märchenprinz', ''], ['Küssen verboten', ''], ['Ganz in weiß', '']]],
  ['troja', 'Troja – Alles wegen Helena', 2010, [
    ['Griechischer Wein', 'Udo Jürgens'], ['Ein Schiff wird kommen', ''], ['Aber dich gibt’s nur einmal für mich', ''], ['Weiße Rosen aus Athen', ''],
    ['Akropolis adieu', 'Mireille Mathieu'], ['Trojaner wir kommen (auf „Ba-Ba-Banküberfall“)', ''], ['Beiß nicht gleich in jeden Apfel', ''],
    ['Weit, weit weg', '']]],
];

// Lied-IDs: <musical>-<nr>, stabil solange die Reihenfolge oben nicht geändert wird (neue Lieder nur hinten anhängen)
const LIEDER = MUSICALS.flatMap(([mid, , , l]) => l.map(([titel, interpret], i) => ({ id: `${mid}-${i + 1}`, mid, titel, interpret })));
module.exports = { MUSICALS, LIEDER };
