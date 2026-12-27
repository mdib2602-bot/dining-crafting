const SIZE_TR: Record<string, string> = {
  regular: 'Standart',
  medium: 'Orta',
  large: 'Büyük',
  small: 'Küçük',
  shareable: 'Paylaşımlık',
  slice: 'Dilim'
};

const CATEGORY_LABEL_TR: Record<string, string> = {
  pizza: 'Pizza',
  sandwiches: 'Sandviçler',
  burgers: 'Burgerler',
  'grills & plates': 'Izgara & Tabaklar',
  'pasta & risotto': 'Makarna & Risotto',
  appetizers: 'Başlangıçlar',
  salads: 'Salatalar',
  sides: 'Yan Ürünler',
  patisserie: 'Pastane & Tatlılar',
  drinks: 'İçecekler',
  'steaks & grills': 'Izgara & Etler',
  seafood: 'Deniz Ürünleri',
  'salads & bowls': 'Salatalar & Kaseler',
  desserts: 'Tatlılar',
  'burgers & wraps': 'Burger & Dürümler',
  'turkish meze': 'Türk Mezeleri',
  // Craft base styles
  'wrap & sandwich': 'Dürüm & Sandviç',
  burger: 'Burger',
  shawarma: 'Şavurma',
  'noodles & pasta': 'Noodle & Makarna',
  plate: 'Tabak',
  'grain bowl': 'Tahıl Kasesi',
  'pide & flatbread': 'Pide & Lavaş',
  'salad bowl': 'Salata Kasesi',
  'panino & toast': 'Panino & Tost'
};

const CATEGORY_BLURB_TR: Record<string, string> = {
  'wood-fired sourdough pizzas': 'Odun ateşinde ekşi mayalı pizzalar',
  'wood-fired sourdough': 'Odun ateşinde ekşi mayalı',
  'artisan toasted sandwiches': 'El yapımı kızarmış sandviçler',
  'grilled and toasted': 'Izgara ve kızarmış',
  'dry-aged gourmet burgers': 'Dinlendirilmiş gurme burgerler',
  'charcoal grills & anatolian mains': 'Kömür ızgaralar & Anadolu ana yemekleri',
  'handmade pasta & truffle risotto': 'El açması makarna & trüflü risotto',
  'aegean mezze & cold starters': 'Ege mezeleri & soğuk başlangıçlar',
  'shareable starters': 'Paylaşımlık başlangıçlar',
  'seasonal aegean & chef salads': 'Mevsimlik Ege & şef salataları',
  'signature accompaniments': 'İmza yan lezzetler',
  'crisp and fresh': 'Çıtır ve taze',
  'istanbul sweets & fine desserts': 'İstanbul tatlıları & özel pastane',
  'soft drinks & artisan mocktails': 'Soğuk içecekler & özel kokteyller',
  'chilled and crafted': 'Soğuk ve el yapımı',
  // Craft style blurbs
  'toasted flatbreads & brioche wraps': 'Kızarmış lavaş ve brioche dürümler',
  'dry-aged & brioche burger builds': 'Dinlendirilmiş ve brioche burger seçimleri',
  'spiced levantine shawarma wraps': 'Baharatlı Levant şavurma dürümleri',
  'fresh pasta & wok noodle bowls': 'Taze makarna ve wok noodle kaseleri',
  'stone-baked sourdough pizza crusts': 'Taş fırında ekşi mayalı pizza tabanları',
  'open chef grill platters': 'Açık şef ızgara tabakları',
  'warm bosphorus rice & quinoa bowls': 'Sıcak Boğaz pilav ve kinoa kaseleri',
  'black sea boat-shaped pide crusts': 'Karadeniz tarzı el açması pide tabanları',
  'crisp aegean & superfood salad bases': 'Çıtır Ege ve süper gıda salata tabanları',
  'pressed sourdough panini & melts': 'Preslenmiş ekşi mayalı panino ve tostlar'
};

const EXACT_DISH_NAME_TR: Record<string, string> = {
  // Original 10 dishes
  'wood-fired margherita': 'Odun Ateşinde Margherita',
  'pepperoni pizza': 'Pepperoni Pizza',
  'grilled chicken sandwich': 'Izgara Tavuklu Sandviç',
  'smoked beef brisket melt': 'Tütsülenmiş Dana Döş Sandviç',
  'crispy fries': 'Çıtır Patates Kızartması',
  'garden herb salad': 'Taze Otlu Bahçe Salatası',
  'mint lemonade': 'Naneli Limonata',
  'iced peach tea': 'Soğuk Şeftalili Çay',
  'halloumi bites': 'Izgara Hellim Lokmaları',
  'garlic focaccia': 'Sarımsaklı Focaccia',
  // Pizza
  'black truffle & burrata pizza': 'Siyah Trüflü & Burrata Pizza',
  'smoked bresaola & arugula pizza': 'Tütsülenmiş Bresaola & Roka Pizza',
  'four cheese & fig honey pizza': 'Dört Peynirli & İncirli Ballı Pizza',
  'artisan sucuk & kashar pizza': 'Özel Sucuklu & Kaşarlı Pizza',
  'pesto chicken & pine nut pizza': 'Pesto Tavuklu & Çam Fıstıklı Pizza',
  // Sandwiches
  'truffle steak ciabatta': 'Trüflü Biftek Ciabatta',
  'crispy halloumi & fig focaccia': 'Çıtır Hellim & İncirli Focaccia',
  'mediterranean roast turkey club': 'Akdeniz Fırın Hindi Club',
  'kayseri pastirma & kashar toast': 'Kayseri Pastırmalı & Kaşarlı Tost',
  // Burgers
  'dry-aged istanbul smash burger': 'Dinlendirilmiş İstanbul Smash Burger',
  'black truffle & gruyere burger': 'Siyah Trüflü & Gravyer Burger',
  'smoked brisket bourbon burger': 'Tütsülenmiş Dana Döş Bourbon Burger',
  'crispy buttermilk chicken burger': 'Çıtır Tavuklu Burger',
  'anatolian lamb & harissa burger': 'Anadolu Kuzulu & Harissa Burger',
  'portobello & halloumi burger': 'Portobello & Hellim Burger',
  // Grills & Plates
  'bosphorus charcoal ribeye steak': 'Boğaz Kömürde Antrikot Biftek',
  'pistachio-crusted lamb rack': 'Antep Fıstıklı Kuzu Pirzola',
  'ottoman beef tenderloin medallions': 'Osmanlı Dana Bonfile Madalyon',
  'chargrilled aegean sea bass': 'Izgara Ege Levreği',
  'saffron herb chicken supreme': 'Safranlı & Otlu Tavuk Supreme',
  'hand-minced adana kebab plate': 'Zırh Kıyma Adana Kebap Tabağı',
  'grilled jumbo prawns & lemon butter': 'Izgara Jumbo Karides & Limon Tereyağı',
  // Pasta & Risotto
  'black truffle tagliatelle': 'Siyah Trüflü Tagliatelle',
  'braised short rib pappardelle': 'Ağır Pişmiş Kaburgalı Pappardelle',
  'saffron & wild mushroom risotto': 'Safranlı & Yabani Mantarlı Risotto',
  'spicy burrata rigatoni': 'Acılı Burrata Rigatoni',
  'bosphorus tiger prawn linguine': 'Boğaz Jumbo Karidesli Linguine',
  'pistachio & basil pesto trofie': 'Antep Fıstıklı & Fesleğen Pestolu Trofie',
  // Appetizers
  'truffle beef carpaccio': 'Trüflü Dana Carpaccio',
  'creamy burrata & heirloom tomato': 'Kremalı Burrata & Ata Domates',
  'smoked baba ghanoush & pita': 'Köz Patlıcan Mütebbel & Pide',
  'crispy calamari & saffron aioli': 'Çıtır Kalamar & Safranlı Aioli',
  'warm hummus with spiced lamb': 'Baharatlı Kuzulu Sıcak Humus',
  // Salads
  'aegean avocado & burrata salad': 'Ege Avokado & Burrata Salatası',
  'chargrilled chicken caesar royale': 'Izgara Tavuklu Sezar Royale',
  'roasted beetroot & goat cheese': 'Fırın Pancar & Keçi Peynirli Salata',
  'quinoa, pomegranate & halloumi': 'Kinoa, Nar & Hellim Salatası',
  'bosphorus grilled salmon greens': 'Boğaz Izgara Somonlu Yeşillikler',
  'crispy duck & fig arugula salad': 'Çıtır Ördek & İncirli Roka Salatası',
  // Sides
  'truffle parmesan pommes frites': 'Trüflü & Parmesanlı Patates Kızartması',
  'chargrilled broccolini & almond': 'Izgara Brokolini & Badem',
  'roasted baby potatoes & zaatar': 'Fırın Bebek Patates & Zahter',
  'creamy smoked potato puree': 'Kremalı Tütsülenmiş Patates Püresi',
  // Patisserie
  'san sebastian burnt cheesecake': 'San Sebastian Cheesecake',
  'warm gaziantep pistachio kunefe': 'Sıcak Gaziantep Fıstıklı Künefe',
  'valrhona chocolate fondant': 'Valrhona Çikolatalı Sufle',
  'saffron & rosewater creme brulee': 'Safranlı & Gül Sulu Krem Brüle',
  'caramelized baklava mille-feuille': 'Karamelize Baklavalı Milföy',
  'espresso mascarpone tiramisu': 'Espresso Mascarpone Tiramisu',
  // Drinks
  'coca-cola classic': 'Coca-Cola Klasik',
  'coca-cola zero sugar': 'Coca-Cola Şekersiz',
  'sprite lemon-lime': 'Sprite Limon-Limet',
  'fanta orange': 'Fanta Portakal',
  'uludag premium gazoz': 'Uludağ Premium Gazoz',
  'san pellegrino sparkling water': 'San Pellegrino Maden Suyu',
  'pomegranate & hibiscus cooler': 'Narlı & Hibiskuslu Soğuk İçecek',
  'freshly pressed valencia orange': 'Taze Sıkılmış Valensiya Portakal Suyu',
  // Craft Bases
  'artisan craft wrap': 'El Yapımı Özel Dürüm',
  'artisan craft burger': 'El Yapımı Özel Burger',
  'artisan craft shawarma': 'El Yapımı Şavurma',
  'artisan craft pasta': 'El Yapımı Özel Makarna',
  'artisan craft pizza': 'El Yapımı Özel Pizza',
  'artisan craft plate': 'El Yapımı Özel Tabak',
  'sourdough craft pizza base': 'Ekşi Mayalı Özel Pizza Tabanı',
  'whole-wheat lavash wrap': 'Tam Buğday Lavaş Dürüm',
  'spinach & herb tortilla wrap': 'Ispanaklı & Otlu Tortilla Dürüm',
  'chickpea & chia flatbread wrap': 'Nohutlu & Chialı Glutensiz Dürüm',
  'charred sourdough durum': 'Közlenmiş Ekşi Mayalı Dürüm',
  'toasted potato sesame burger': 'Susamlı Patates Ekmeği Burger',
  'bavarian pretzel craft burger': 'Bavyera Pretzel Ekmeği Burger',
  'activated charcoal brioche burger': 'Aktif Karbonlu Brioche Burger',
  'crisp romaine low-carb burger': 'Düşük Karbonhidratlı Marul Burger',
  'crispy saj flatbread shawarma': 'Çıtır Sac Ekmeğinde Şavurma',
  'artisan pita pocket shawarma': 'El Yapımı Pide Şavurma',
  'sliced shawarma box base': 'Dilimlenmiş Şavurma Tabağı Tabanı',
  'smoked chili lavash shawarma': 'Tütsü Acılı Lavaş Şavurma',
  'fresh egg tagliatelle base': 'Taze Yumurtalı Tagliatelle Tabanı',
  'thick wok udon noodle base': 'Wok Udon Noodle Tabanı',
  'bronze-die rigatoni base': 'Bronz Kalıp Rigatoni Tabanı',
  'forbidden rice noodle base': 'Siyah Pirinç Noodle Tabanı',
  'neapolitan thin crust base': 'Napoli İnce Hamur Tabanı',
  'white truffle cream crust base': 'Beyaz Trüf Kremalı Hamur Tabanı',
  'organic spelt & seed crust base': 'Organik Siyez & Tohumlu Taban',
  'crispy roman pinsa base': 'Çıtır Roma Pinsa Tabanı',
  'saffron basmati grill plate': 'Safranlı Basmati Izgara Tabağı',
  'smoked potato puree plate': 'Tütsü Patates Püreli Tabak',
  'anatolian bulgur & mezze plate': 'Anadolu Bulgur & Meze Tabağı',
  'low-carb grilled greens plate': 'Izgara Yeşillikli Düşük Karb Tabak',
  'bosphorus quinoa bowl base': 'Boğaz Kinoa Kasesi Tabanı',
  'fragrant jasmine rice bowl': 'Yasemin Pirinç Kasesi',
  'wild rice & harvest bowl': 'Yabani Pirinç & Hasat Kasesi',
  'mediterranean farro bowl': 'Akdeniz Farro Kasesi',
  'herbed cauliflower rice bowl': 'Otlu Karnabahar Pirinç Kasesi',
  'black sea butter pide base': 'Karadeniz Tereyağlı Pide Tabanı',
  'kars kashar stuffed-edge pide': 'Kars Kaşarlı Kenar Dolgulu Pide',
  'stone-crisp lahmacun flatbread': 'Taş Fırın Çıtır Lahmacun Tabanı',
  'roasted garlic & rosemary pide': 'Fırın Sarımsaklı & Biberiyeli Pide',
  'wholegrain einkorn pide base': 'Tam Tahıllı Siyez Pide Tabanı',
  'aegean baby greens base': 'Ege Bebek Yeşillikleri Tabanı',
  'baby gem & romaine crunch': 'Çıtır Marul & Akdeniz Yeşilliği',
  'massaged kale & quinoa base': 'Kale & Kinoa Salata Tabanı',
  'warm roasted veggie salad base': 'Ilık Fırın Sebze Salata Tabanı',
  'crisp sesame slaw base': 'Çıtır Susamlı Lahana Salatası Tabanı',
  'pressed italian ciabatta panino': 'Preslenmiş İtalyan Ciabatta Panino',
  'rosemary focaccia melt base': 'Biberiyeli Focaccia Tost Tabanı',
  'country sourdough tartine base': 'Köy Ekşi Mayalı Tartine Tabanı',
  'flaky brioche toastie base': 'Tereyağlı Brioche Tost Tabanı',
  'nordic seeded rye panino': 'Tohumlu Çavdar Panino'
};

const EXACT_ADDON_NAME_TR: Record<string, string> = {
  'extra buffalo mozzarella': 'Ekstra Manda Mozzarella',
  'avocado & chickpea topping': 'Avokado & Nohut',
  'charred herb chicken boost': 'Izgara Otlu Tavuk',
  'roasted garlic aioli': 'Fırın Sarımsaklı Aioli',
  'grilled chicken breast': 'Izgara Tavuk Göğsü',
  'beef shawarma strips': 'Dana Şavurma Dilimleri',
  'crispy chicken tender': 'Çıtır Tavuk Şerit',
  'smoked beef brisket': 'Tütsülenmiş Dana Döş',
  'aged cheddar slice': 'Dinlendirilmiş Cheddar Dilimi',
  'caramelized onions & pickles': 'Karamelize Soğan & Turşu',
  'fresh arugula & tomato': 'Taze Roka & Domates',
  'truffle mayo': 'Trüflü Mayonez',
  'spicy harissa glaze': 'Acılı Harissa Sos',
  'double smash beef patty': 'Çift Smash Dana Köfte',
  'smoky burger sauce': 'Tütsülü Burger Sosu',
  'sharp wrap cheddar': 'Keskin Cheddar Peyniri',
  'marinated chicken shawarma': 'Marine Tavuk Şavurma',
  'grilled halloumi cubes': 'Izgara Hellim Küpleri',
  'pickled turnips & sumac onions': 'Şalgam Turşusu & Sumaklı Soğan',
  'toum garlic cream': 'Sarımsaklı Toum Kreması',
  'seared garlic shrimp': 'Sarımsaklı Karides',
  'aged parmesan shavings': 'Dinlendirilmiş Parmesan Yaprakları',
  'sauteed wild mushrooms': 'Sote Yabani Mantar',
  'creamy alfredo pesto': 'Kremalı Alfredo Pesto',
  'arrabbiata chili sauce': 'Acılı Arrabbiata Sos',
  'beef pepperoni slices': 'Dana Pepperoni Dilimleri',
  'roasted chicken pesto strips': 'Fırın Pesto Tavuk Şeritleri',
  'kalamata olives & sweet basil': 'Kalamata Zeytin & Taze Fesleğen',
  'chili honey drizzle': 'Acılı Bal Sosu',
  'chargrilled ribeye strips': 'Izgara Antrikot Dilimleri',
  'herb lemon chicken skewers': 'Limonlu Otlu Tavuk Şiş',
  'feta & zaatar crumble': 'Beyaz Peynir & Zahter',
  'tahini lemon dressing': 'Tahinli Limon Sosu',
  'seared aegean sea bass cubes': 'Izgara Ege Levreği Küpleri',
  'smoked salmon ribbons': 'Tütsülenmiş Somon Dilimleri',
  'spiced adana lamb crumble': 'Baharatlı Adana Kuzu Kıyma',
  'roast turkey breast slices': 'Fırın Hindi Göğsü Dilimleri',
  'confit duck shreds': 'Konfit Ördek Tiftiği',
  'cured kayseri pastirma': 'Kayseri Pastırması',
  'organic soft-boiled egg': 'Organik Rafadan Yumurta',
  'fresh pugliese burrata ball': 'Taze Puglia Burrata',
  'aged kars kashar cheese': 'Eski Kars Kaşarı',
  'whipped aegean goat cheese': 'Çırpılmış Ege Keçi Peyniri',
  'swiss gruyere melt': 'İsviçre Gravyer Peyniri',
  'shaved black truffle': 'Taze Rendelenmiş Siyah Trüf',
  'roasted porcini mushrooms': 'Fırın Porçini Mantarı',
  'heirloom cherry tomatoes': 'Ata Çeri Domates',
  'charred broccolini florets': 'Izgara Brokolini',
  'fresh avocado fan': 'Taze Avokado Dilimleri',
  'ruby pomegranate jewels': 'Nar Taneleri',
  'caramelized anatolian figs': 'Karamelize Anadolu İnciri',
  'crushed gaziantep pistachios': 'Kırılmış Gaziantep Fıstığı',
  'toasted pine nuts': 'Kavrulmuş Çam Fıstığı',
  'crispy shallot crunch': 'Çıtır Arpacık Soğan',
  'white truffle aioli': 'Beyaz Trüflü Aioli',
  'pomegranate molasses glaze': 'Nar Ekşisi Glaze',
  'aged balsamic & basil oil': 'Balsamik & Fesleğen Yağı',
  'yuzu citrus vinaigrette': 'Yuzu Narenciye Sosu'
};

const EXACT_DISH_DESC_TR: Record<string, string> = {
  'char-grilled herb chicken, crisp greens, and garlic aioli on toasted brioche.':
    'Kızarmış brioche ekmeği üzerinde ızgara otlu tavuk, taze yeşillikler ve sarımsaklı aioli.',
  'double-cut char-grilled herb chicken with toasted brioche and herb slaw.':
    'Kızarmış brioche ekmeği ve otlu lahana salatası ile çift porsiyon ızgara otlu tavuk.',
  'hand-cut golden potatoes tossed in rosemary sea salt.':
    'Biberiyeli deniz tuzu ile harmanlanmış el kesimi altın sarısı patates kızartması.',
  'generous sharing portion of rosemary sea-salt golden fries.':
    'Biberiyeli deniz tuzlu altın sarısı patates kızartması, bol paylaşım porsiyonu.',
  'san marzano tomato, fresh buffalo mozzarella, and sweet basil.':
    'San Marzano domatesi, taze manda mozzarella ve taze fesleğen.',
  '14-inch stone-baked sourdough crust with mozzarella and basil.':
    'Mozzarella ve taze fesleğenli 35 cm taş fırında ekşi mayalı pizza hamuru.',
  'crisp beef pepperoni, aged provolone, oregano, and chili honey.':
    'Çıtır dana pepperoni, dinlendirilmiş provolone, kekik ve acılı bal.',
  '14-inch stone-baked crust loaded with crisp pepperoni and honey.':
    'Çıtır pepperoni ve balla hazırlanan 35 cm taş fırın pizza hamuru.',
  'slow-braised brisket, caramelized onions, and aged cheddar.':
    'Ağır pişmiş dana döş, karamelize soğan ve dinlendirilmiş cheddar.',
  'extra brisket and melted cheddar on artisan sourdough.':
    'Artizan ekşi mayalı ekmek üzerinde ekstra dana döş ve eritilmiş cheddar.',
  'golden fried cypriot halloumi with pomegranate glaze and mint.':
    'Nar ekşisi glazürü ve taze nane ile altın sarısı kızarmış Kıbrıs hellimi.',
  'table-sized platter of crispy halloumi and pomegranate glaze.':
    'Nar ekşisi glazürü ile masaya paylaşım boy çıtır hellim tabağı.',
  'warm rosemary focaccia brushed with roasted garlic olive oil.':
    'Fırınlanmış sarımsaklı zeytinyağı sürülmüş ılık biberiyeli focaccia.',
  'baby greens, roasted chickpeas, cucumber, and lemon vinaigrette.':
    'Körpe yeşillikler, fırınlanmış nohut, salatalık ve limonlu sos.',
  'freshly pressed lemon, crushed garden mint, and cane syrup.':
    'Taze sıkılmış limon, ezilmiş bahçe nanesi ve kamış şekeri şurubu.',
  'tall chilled pitcher glass of fresh mint lemonade.':
    'Buz gibi uzun bardakta taze naneli limonata.',
  'cold-brewed black tea infused with white peach and soda.':
    'Beyaz şeftali ve maden suyu ile demlenmiş soğuk siyah çay.',
  'tall sparkling peach iced tea over clear ice.':
    'Berrak buz üzerinde uzun bardak gazlı şeftalili soğuk çay.',
  '48-hour sourdough crust, creamy pugliese burrata, shaved black truffle, and aged parmesan.':
    '48 saat fermente ekşi mayalı hamur, kremalı Puglia burrata, rendelenmiş siyah trüf ve dinlendirilmiş parmesan.',
  '14-inch stone-baked sourdough crust finished tableside with black truffle oil.':
    'Masada siyah trüf yağı ile tamamlanan 35 cm taş fırında ekşi mayalı hamur.',
  'air-cured beef bresaola, baby wild arugula, shaved grana, and lemon olive oil.':
    'Kurutulmuş dana bresaola, yabani roka, rendelenmiş grana peyniri ve limonlu zeytinyağı.',
  'mozzarella, gorgonzola, aged kashar, parmesan, caramelized figs, and wildflower honey.':
    'Mozzarella, gorgonzola, eski kaşar, parmesan, karamelize incir ve kır çiçeği balı.',
  'spiced anatolian beef sucuk, melted kars kashar, charred green peppers, and oregano.':
    'Baharatlı Anadolu dana sucuğu, eritilmiş Kars kaşarı, közlenmiş yeşil biber ve kekik.',
  'chargrilled herb chicken, genovese basil pesto, buffalo mozzarella, and toasted pine nuts.':
    'Izgara otlu tavuk, Cenova fesleğen pesto, manda mozzarella ve kavrulmuş çam fıstığı.',
  'seared prime ribeye slices, truffle aioli, aged gruyere, and caramelized shallots on warm ciabatta.':
    'Ilık ciabatta ekmeği üzerinde mühürlenmiş antrikot dilimleri, trüflü aioli, dinlendirilmiş gruyere ve karamelize arpacık soğan.',
  'charred cypriot halloumi, black fig jam, wild arugula, and toasted pistachio on rosemary focaccia.':
    'Biberiyeli focaccia üzerinde ızgara Kıbrıs hellimi, siyah incir reçeli, yabani roka ve kavrulmuş Antep fıstığı.'
};

const CULINARY_WORD_MAP: [string, string][] = [
  ['san marzano tomato', 'San Marzano domatesi'],
  ['fresh buffalo mozzarella', 'taze manda mozzarella'],
  ['buffalo mozzarella', 'manda mozzarella'],
  ['stone-baked sourdough crust', 'taş fırında ekşi mayalı hamur'],
  ['sweet basil', 'taze fesleğen'],
  ['pomegranate glaze', 'nar ekşisi glazürü'],
  ['chili honey', 'acılı bal'],
  ['sea salt', 'deniz tuzu'],
  ['caramelized onions', 'karamelize soğan'],
  ['aged cheddar', 'dinlendirilmiş cheddar'],
  ['baby greens', 'körpe yeşillikler'],
  ['roasted chickpeas', 'fırınlanmış nohut'],
  ['lemon vinaigrette', 'limonlu sos'],
  ['crisp greens', 'taze yeşillikler'],
  ['garlic aioli', 'sarımsaklı aioli'],
  ['herb slaw', 'otlu lahana salatası'],
  ['freshly pressed', 'taze sıkılmış'],
  ['cold-brewed', 'soğuk demlenmiş'],
  ['wood-fired', 'Odun Ateşinde'],
  ['charcoal-grilled', 'Kömürde Izgara'],
  ['charcoal', 'Kömürde'],
  ['char-grilled', 'Izgara'],
  ['chargrilled', 'Izgara'],
  ['slow-roasted', 'Fırında Ağır Pişmiş'],
  ['slow-braised', 'Ağır Pişmiş'],
  ['hand-cut', 'El Kesimi'],
  ['hand-minced', 'Zırh Kıyma'],
  ['hand-rolled', 'El Açması'],
  ['hand-shaped', 'El Yapımı'],
  ['handmade', 'El Yapımı'],
  ['house-made', 'Ev Yapımı'],
  ['house-baked', 'Ev Yapımı'],
  ['dry-aged', 'Dinlendirilmiş'],
  ['stone-baked', 'Taş Fırın'],
  ['pan-roasted', 'Tavada Pişirilmiş'],
  ['sourdough', 'ekşi mayalı'],
  ['caramelized', 'karamelize'],
  ['blistered', 'közlenmiş'],
  ['chilled', 'soğutulmuş'],
  ['iced', 'soğuk'],
  ['warm', 'sıcak'],
  ['golden', 'altın sarısı'],
  ['grilled', 'ızgara'],
  ['roasted', 'fırınlanmış'],
  ['smoked', 'füme'],
  ['crispy', 'çıtır'],
  ['crisp', 'çıtır'],
  ['spicy', 'acılı'],
  ['creamy', 'kremalı'],
  ['silky', 'ipeksi'],
  ['velvety', 'kadifemsi'],
  ['truffle', 'trüflü'],
  ['classic', 'klasik'],
  ['fresh', 'taze'],
  ['freshly', 'taze'],
  ['shaved', 'rendelenmiş'],
  ['aged', 'dinlendirilmiş'],
  ['melted', 'eritilmiş'],
  ['toasted', 'kızarmış'],
  ['pickled', 'turşulu'],
  ['sparkling', 'gazlı'],
  ['buffalo', 'manda'],
  ['brioche', 'brioche ekmeği'],
  ['rosemary', 'biberiye'],
  ['oregano', 'kekik'],
  ['cucumber', 'salatalık'],
  ['vinaigrette', 'sos'],
  ['chicken', 'Tavuk'],
  ['beef', 'Dana'],
  ['lamb', 'Kuzu'],
  ['turkey', 'Hindi'],
  ['duck', 'Ördek'],
  ['seabass', 'Levrek'],
  ['sea bass', 'Levrek'],
  ['salmon', 'Somon'],
  ['shrimp', 'Karides'],
  ['prawn', 'Karides'],
  ['prawns', 'Karides'],
  ['calamari', 'Kalamar'],
  ['ribeye', 'Antrikot'],
  ['tenderloin', 'Bonfile'],
  ['brisket', 'Dana Döş'],
  ['shawarma', 'Şavurma'],
  ['kebab', 'Kebap'],
  ['sandwich', 'Sandviç'],
  ['wrap', 'Dürüm'],
  ['salad', 'Salata'],
  ['pasta', 'Makarna'],
  ['noodles', 'Noodle'],
  ['rice', 'Pilav'],
  ['fries', 'Patates Kızartması'],
  ['potato', 'Patates'],
  ['potatoes', 'Patates'],
  ['mushrooms', 'Mantar'],
  ['mushroom', 'Mantar'],
  ['garlic', 'Sarımsaklı'],
  ['cheese', 'Peynir'],
  ['halloumi', 'Hellim'],
  ['feta', 'Beyaz Peynir'],
  ['tomatoes', 'Domates'],
  ['tomato', 'Domates'],
  ['arugula', 'Roka'],
  ['basil', 'Fesleğen'],
  ['olives', 'Zeytin'],
  ['onions', 'Soğan'],
  ['onion', 'Soğan'],
  ['pistachios', 'Antep Fıstığı'],
  ['pistachio', 'Antep Fıstıklı'],
  ['walnuts', 'Ceviz'],
  ['almond', 'Badem'],
  ['pomegranate', 'Nar'],
  ['figs', 'İncir'],
  ['fig', 'İncirli'],
  ['lemonade', 'Limonata'],
  ['lemon', 'Limon'],
  ['mint', 'Nane'],
  ['orange', 'Portakal'],
  ['peach', 'Şeftali'],
  ['honey', 'Ballı'],
  ['chocolate', 'Çikolatalı'],
  ['vanilla', 'Vanilyalı'],
  ['olive oil', 'zeytinyağı'],
  ['served', 'servis edilir'],
  ['finished', 'tamamlanır'],
  ['topped', 'süslenir'],
  ['tossed', 'harmanlanır'],
  ['bottle', 'şişe'],
  ['crust', 'hamur'],
  ['plate', 'Tabak'],
  ['bowl', 'Kase'],
  ['base', 'Tabanı'],
  ['bites', 'Lokmaları'],
  ['strips', 'Dilimleri'],
  ['brushed', 'sürülerek'],
  ['over', 'üzerinde'],
  ['with', 'ile'],
  ['and', 've']
];

function fallbackTranslateCulinary(text: string): string {
  let out = text;
  for (const [en, tr] of CULINARY_WORD_MAP) {
    const escaped = en.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    out = out.replace(new RegExp(`\\b${escaped}\\b`, 'gi'), tr);
  }
  return out;
}

export function localizeSize(size: string, lang: 'en' | 'tr'): string {
  if (lang !== 'tr') return size;
  return SIZE_TR[size.trim().toLowerCase()] ?? size;
}

export function localizeCategoryLabel(label: string, lang: 'en' | 'tr'): string {
  if (lang !== 'tr') return label;
  return CATEGORY_LABEL_TR[label.trim().toLowerCase()] ?? label;
}

export function localizeCategoryBlurb(blurb: string, lang: 'en' | 'tr'): string {
  if (lang !== 'tr' || !blurb) return blurb;
  const exact = CATEGORY_BLURB_TR[blurb.trim().toLowerCase()];
  return exact ?? fallbackTranslateCulinary(blurb);
}

export function translateDishNameTr(name: string): string {
  const key = name.trim().toLowerCase();
  if (!key) return name;
  return EXACT_DISH_NAME_TR[key] ?? EXACT_ADDON_NAME_TR[key] ?? fallbackTranslateCulinary(name);
}

export function translateDishDescTr(desc: string): string {
  if (!desc || !desc.trim()) return desc;
  const exact = EXACT_DISH_DESC_TR[desc.trim().toLowerCase()];
  return exact ?? fallbackTranslateCulinary(desc);
}

export function localizeAddonName(name: string, lang: 'en' | 'tr'): string {
  if (lang !== 'tr') return name;
  const key = name.trim().toLowerCase();
  return EXACT_ADDON_NAME_TR[key] ?? fallbackTranslateCulinary(name);
}
