// Idempotent Istanbul Fine-Dining 10×10 Catalog, Soft Drinks, Supplies & Auto-Recipes Seed

const CATEGORY_SEEDS = [
  ['menu_category', 'Pizza', 'Pizza', 'pizza', 'Wood-fired sourdough pizzas', 'main', 'Pizza', 1],
  ['menu_category', 'Sandwiches', 'Sandwiches', 'sandwiches', 'Artisan toasted sandwiches', 'main', 'Sandwiches', 2],
  ['menu_category', 'Burgers', 'Burgers', 'burgers', 'Dry-aged gourmet burgers', 'main', 'Burgers', 3],
  ['menu_category', 'Grills & Plates', 'Grills & Plates', 'grills-plates', 'Charcoal grills & Anatolian mains', 'main', 'Grills & Plates', 4],
  ['menu_category', 'Pasta & Risotto', 'Pasta & Risotto', 'pasta-risotto', 'Handmade pasta & truffle risotto', 'main', 'Pasta & Risotto', 5],
  ['menu_category', 'Appetizers', 'Appetizers', 'appetizers', 'Aegean mezze & cold starters', 'extra', 'Appetizers', 6],
  ['menu_category', 'Salads', 'Salads', 'salads', 'Seasonal Aegean & chef salads', 'side', 'Salads', 7],
  ['menu_category', 'Sides', 'Sides', 'sides', 'Signature accompaniments', 'side', 'Sides', 8],
  ['menu_category', 'Patisserie', 'Patisserie', 'patisserie', 'Istanbul sweets & fine desserts', 'extra', 'Patisserie', 9],
  ['menu_category', 'Drinks', 'Drinks', 'drinks', 'Soft drinks & artisan mocktails', 'drink', 'Drinks', 10],
  ['craft_base', 'wrap-sandwich', 'Wrap & Sandwich', 'wrap-sandwich', 'Toasted flatbreads & brioche wraps', 'main', 'Sandwiches', 1],
  ['craft_base', 'burger', 'Burger', 'burger', 'Dry-aged & brioche burger builds', 'main', 'Burgers', 2],
  ['craft_base', 'shawarma', 'Shawarma', 'shawarma', 'Spiced Levantine shawarma wraps', 'main', 'Sandwiches', 3],
  ['craft_base', 'noodles-pasta', 'Noodles & Pasta', 'noodles-pasta', 'Fresh pasta & wok noodle bowls', 'main', 'Pasta & Risotto', 4],
  ['craft_base', 'pizza', 'Pizza', 'pizza', 'Stone-baked sourdough pizza crusts', 'main', 'Pizza', 5],
  ['craft_base', 'plate', 'Plate', 'plate', 'Open chef grill platters', 'main', 'Grills & Plates', 6],
  ['craft_base', 'bowl', 'Grain Bowl', 'bowl', 'Warm Bosphorus rice & quinoa bowls', 'main', 'Grills & Plates', 7],
  ['craft_base', 'pide-flatbread', 'Pide & Flatbread', 'pide-flatbread', 'Black Sea boat-shaped pide crusts', 'main', 'Pizza', 8],
  ['craft_base', 'salad-bowl', 'Salad Bowl', 'salad-bowl', 'Crisp Aegean & superfood salad bases', 'side', 'Salads', 9],
  ['craft_base', 'panino', 'Panino & Toast', 'panino', 'Pressed sourdough panini & melts', 'main', 'Sandwiches', 10],
  ['product_type', 'Seafood & Specialty', 'Seafood & Specialty', 'seafood-specialty', '', 'main', 'General', 8],
  ['product_type', 'Patisserie & Bakery', 'Patisserie & Bakery', 'patisserie-bakery', '', 'main', 'General', 9]
];

const RAW_SUPPLY_SEEDS = [
  ['Prime Beef Ribeye & Tenderloin', 'RAW-BEEF-05', 'Proteins & Meat', 'kg', 25, 6],
  ['Anatolian Lamb Rack & Mince', 'RAW-LAMB-06', 'Proteins & Meat', 'kg', 20, 5],
  ['Roast Turkey & Duck Breast', 'RAW-PLTY-07', 'Proteins & Meat', 'kg', 16, 4],
  ['Fresh Aegean Sea Bass & Salmon', 'RAW-SEA-01', 'Seafood & Specialty', 'kg', 18, 5],
  ['Tiger Prawns & Calamari', 'RAW-SEA-02', 'Seafood & Specialty', 'kg', 14, 4],
  ['Black Truffle & Porcini Mushrooms', 'RAW-TRF-01', 'Seafood & Specialty', 'kg', 4, 1],
  ['Burrata, Gruyere & Mascarpone', 'RAW-DAI-03', 'Dairy & Cheese', 'kg', 18, 4],
  ['Aged Parmesan & Goat Cheese', 'RAW-DAI-04', 'Dairy & Cheese', 'kg', 12, 3],
  ['Artisan Pasta, Arborio Rice & Noodles', 'RAW-PST-01', 'Dry Goods & Breads', 'kg', 32, 8],
  ['Brioche Buns, Ciabatta & Sourdough Loaves', 'RAW-BRD-03', 'Dry Goods & Breads', 'pcs', 120, 25],
  ['Quinoa, Bulgur & Heirloom Grains', 'RAW-GRN-01', 'Dry Goods & Breads', 'kg', 20, 5],
  ['Gaziantep Pistachios & Kadayif Filo', 'RAW-PAT-01', 'Patisserie & Bakery', 'kg', 14, 3],
  ['Valrhona Dark Chocolate & Cream', 'RAW-PAT-02', 'Patisserie & Bakery', 'kg', 12, 3],
  ['Espresso Beans & Rosewater Syrup', 'RAW-PAT-03', 'Patisserie & Bakery', 'kg', 10, 2],
  ['Assorted Soft Drink Cans (Cola, Sprite, Fanta, Gazoz)', 'RAW-BEV-01', 'Beverages', 'pcs', 240, 48],
  ['San Pellegrino Sparkling Water (750ml)', 'RAW-BEV-02', 'Beverages', 'pcs', 96, 24],
  ['Fresh Pomegranate, Hibiscus & Valencia Oranges', 'RAW-BEV-03', 'Beverages', 'kg', 24, 6]
];

// Price updates for the 18 initial kitchen.sql variants -> Istanbul luxury dining TRY minor units
const EXISTING_MENU_PRICE_UPDATES = [
  ['chicken-sandwich', 'Regular', 52000],
  ['chicken-sandwich', 'Large', 64000],
  ['crispy-fries', 'Regular', 24000],
  ['crispy-fries', 'Large', 32000],
  ['margherita-pizza', 'Medium', 56000],
  ['margherita-pizza', 'Large', 72000],
  ['pepperoni-pizza', 'Medium', 68000],
  ['pepperoni-pizza', 'Large', 84000],
  ['brisket-melt', 'Regular', 69000],
  ['brisket-melt', 'Large', 82000],
  ['halloumi-bites', 'Regular', 39000],
  ['halloumi-bites', 'Shareable', 54000],
  ['garlic-focaccia', 'Regular', 29000],
  ['herb-salad', 'Regular', 32000],
  ['mint-lemonade', 'Regular', 19500],
  ['mint-lemonade', 'Large', 24500],
  ['peach-iced-tea', 'Regular', 19000],
  ['peach-iced-tea', 'Large', 23500]
];

// Price updates for original craft bases -> Istanbul fine-dining TRY minor units
const EXISTING_CRAFT_PRICE_UPDATES = [
  ['artisan-wrap', 'Regular', 42000],
  ['artisan-wrap', 'Large', 52000],
  ['craft-burger', 'Regular', 54000],
  ['craft-burger', 'Large', 68000],
  ['craft-shawarma', 'Regular', 48000],
  ['craft-shawarma', 'Large', 59000],
  ['craft-pasta', 'Regular', 51000],
  ['craft-pasta', 'Large', 64000],
  ['craft-pizza', 'Regular', 49000],
  ['craft-pizza', 'Large', 65000],
  ['craft-plate', 'Regular', 62000],
  ['craft-plate', 'Large', 78000]
];

// [item_key, category, name, description, size, price, calories, protein_g, fiber_g, minutes, capacity, stock, meal_role, recipeSkus]
// recipeSkus: [[sku, qty], ...]
const MAIN_MENU_DISHES = [
  // 1. Pizza (2 existing + 5 new = 7 plates)
  ['truffle-burrata-pizza', 'Pizza', 'Black Truffle & Burrata Pizza', '48-hour sourdough crust, creamy Pugliese burrata, shaved black truffle, and aged parmesan.', 'Medium', 89000, 760, 31, 5, 11, 2, 25, 'main', [['RAW-FLR-02', 0.22], ['RAW-DAI-03', 0.14], ['RAW-TRF-01', 0.02]]],
  ['truffle-burrata-pizza', 'Pizza', 'Black Truffle & Burrata Pizza', '14-inch stone-baked sourdough crust finished tableside with black truffle oil.', 'Large', 109000, 1020, 42, 6, 12, 2, 20, 'main', [['RAW-FLR-02', 0.3], ['RAW-DAI-03', 0.18], ['RAW-TRF-01', 0.03]]],
  ['bresaola-arugula-pizza', 'Pizza', 'Smoked Bresaola & Arugula Pizza', 'Air-cured beef bresaola, baby wild arugula, shaved grana, and lemon olive oil.', 'Medium', 82000, 710, 35, 4, 10, 2, 24, 'main', [['RAW-FLR-02', 0.22], ['RAW-BRK-03', 0.09], ['RAW-VEG-01', 0.06]]],
  ['four-cheese-fig-pizza', 'Pizza', 'Four Cheese & Fig Honey Pizza', 'Mozzarella, gorgonzola, aged kashar, parmesan, caramelized figs, and wildflower honey.', 'Medium', 74000, 820, 33, 4, 10, 2, 25, 'main', [['RAW-FLR-02', 0.22], ['RAW-DAI-01', 0.12], ['RAW-DAI-04', 0.06]]],
  ['turkish-sucuk-pizza', 'Pizza', 'Artisan Sucuk & Kashar Pizza', 'Spiced Anatolian beef sucuk, melted Kars kashar, charred green peppers, and oregano.', 'Medium', 72000, 840, 36, 4, 10, 2, 28, 'main', [['RAW-FLR-02', 0.22], ['RAW-PEP-04', 0.1], ['RAW-DAI-01', 0.12]]],
  ['pesto-chicken-pizza', 'Pizza', 'Pesto Chicken & Pine Nut Pizza', 'Chargrilled herb chicken, Genovese basil pesto, buffalo mozzarella, and toasted pine nuts.', 'Medium', 76000, 770, 38, 5, 11, 2, 26, 'main', [['RAW-FLR-02', 0.22], ['RAW-CHK-01', 0.14], ['RAW-OIL-01', 0.025]]],

  // 2. Sandwiches (2 existing + 4 new = 6 plates)
  ['truffle-steak-ciabatta', 'Sandwiches', 'Truffle Steak Ciabatta', 'Seared prime ribeye slices, truffle aioli, aged gruyere, and caramelized shallots on warm ciabatta.', 'Regular', 78000, 690, 42, 3, 9, 2, 24, 'main', [['RAW-BRD-03', 1], ['RAW-BEEF-05', 0.16], ['RAW-TRF-01', 0.015]]],
  ['halloumi-fig-focaccia', 'Sandwiches', 'Crispy Halloumi & Fig Focaccia', 'Charred Cypriot halloumi, black fig jam, wild arugula, and toasted pistachio on rosemary focaccia.', 'Regular', 56000, 580, 24, 5, 7, 3, 28, 'main', [['RAW-BRD-03', 1], ['RAW-DAI-02', 0.12], ['RAW-VEG-01', 0.08]]],
  ['roast-turkey-club', 'Sandwiches', 'Mediterranean Roast Turkey Club', 'Herb-roasted turkey breast, crisp beef bacon, avocado, heirloom tomato, and lemon mayo.', 'Regular', 61000, 590, 37, 4, 7, 3, 26, 'main', [['RAW-BRD-03', 1], ['RAW-PLTY-07', 0.14], ['RAW-VEG-02', 0.08]]],
  ['pastrami-kashar-sourdough', 'Sandwiches', 'Kayseri Pastirma & Kashar Toast', 'Pressed country sourdough filled with cured Kayseri pastirma, aged kashar, and heirloom tomato.', 'Regular', 64000, 630, 34, 4, 7, 3, 26, 'main', [['RAW-BRD-03', 1], ['RAW-BRK-03', 0.1], ['RAW-DAI-01', 0.09]]],

  // 3. Burgers (6 new plates)
  ['istanbul-smash-burger', 'Burgers', 'Dry-Aged Istanbul Smash Burger', 'Double dry-aged beef smash patties, aged cheddar, house pickles, and signature smoky sauce on brioche.', 'Regular', 66000, 790, 44, 3, 10, 3, 30, 'main', [['RAW-BRD-03', 1], ['RAW-BEEF-05', 0.18], ['RAW-DAI-01', 0.05]]],
  ['truffle-gruyere-burger', 'Burgers', 'Black Truffle & Gruyere Burger', 'Prime beef patty, melted Swiss gruyere, sauteed porcini mushrooms, and black truffle mayo.', 'Regular', 79000, 840, 46, 4, 11, 2, 24, 'main', [['RAW-BRD-03', 1], ['RAW-BEEF-05', 0.2], ['RAW-DAI-03', 0.06], ['RAW-TRF-01', 0.015]]],
  ['brisket-bourbon-burger', 'Burgers', 'Smoked Brisket Bourbon Burger', '12-hour smoked beef brisket over a seared patty with crispy shallots and aged cheddar.', 'Regular', 76000, 880, 49, 3, 11, 2, 22, 'main', [['RAW-BRD-03', 1], ['RAW-BRK-03', 0.16], ['RAW-DAI-01', 0.05]]],
  ['buttermilk-chicken-burger', 'Burgers', 'Crispy Buttermilk Chicken Burger', 'Golden spiced chicken fillet, dill slaw, pickled cucumber, and roasted garlic aioli.', 'Regular', 58000, 720, 36, 4, 10, 3, 28, 'main', [['RAW-BRD-03', 1], ['RAW-CHK-01', 0.18], ['RAW-VEG-02', 0.06]]],
  ['anatolian-lamb-burger', 'Burgers', 'Anatolian Lamb & Harissa Burger', 'Chargrilled spiced lamb patty, whipped feta, pickled turnips, and smoky harissa glaze.', 'Regular', 71000, 760, 41, 3, 11, 2, 24, 'main', [['RAW-BRD-03', 1], ['RAW-LAMB-06', 0.18], ['RAW-DAI-04', 0.05]]],
  ['portobello-halloumi-burger', 'Burgers', 'Portobello & Halloumi Burger', 'Balsamic roasted portobello cap, grilled halloumi, avocado cream, and baby greens.', 'Regular', 54000, 610, 23, 6, 9, 3, 26, 'main', [['RAW-BRD-03', 1], ['RAW-DAI-02', 0.12], ['RAW-VEG-01', 0.09]]],

  // 4. Grills & Plates (7 new plates)
  ['bosphorus-ribeye', 'Grills & Plates', 'Bosphorus Charcoal Ribeye Steak', '300g dry-aged prime ribeye grilled over oak charcoal with bone marrow herb butter and roasted garlic.', '300g', 185000, 820, 64, 2, 16, 2, 18, 'main', [['RAW-BEEF-05', 0.3], ['RAW-OIL-01', 0.025], ['RAW-VEG-01', 0.08]]],
  ['pistachio-lamb-rack', 'Grills & Plates', 'Pistachio-Crusted Lamb Rack', 'Anatolian lamb rack coated in Gaziantep pistachio herbs with pomegranate jus and smoked puree.', 'Regular', 168000, 740, 52, 4, 17, 2, 18, 'main', [['RAW-LAMB-06', 0.28], ['RAW-PAT-01', 0.04], ['RAW-VEG-01', 0.09]]],
  ['ottoman-tenderloin', 'Grills & Plates', 'Ottoman Beef Tenderloin Medallions', 'Chargrilled beef tenderloin medallions served with black peppercorn demi-glace and crispy sage.', '250g', 175000, 690, 56, 2, 15, 2, 18, 'main', [['RAW-BEEF-05', 0.25], ['RAW-OIL-01', 0.02]]],
  ['aegean-sea-bass', 'Grills & Plates', 'Chargrilled Aegean Sea Bass', 'Line-caught Aegean sea bass fillet with blistered cherry tomatoes, capers, and lemon olive oil.', 'Regular', 112000, 480, 44, 3, 13, 2, 22, 'main', [['RAW-SEA-01', 0.24], ['RAW-VEG-01', 0.1], ['RAW-OIL-01', 0.025]]],
  ['saffron-chicken-supreme', 'Grills & Plates', 'Saffron Herb Chicken Supreme', 'Pan-roasted free-range chicken breast in velvety saffron cream with charred seasonal greens.', 'Regular', 82000, 560, 48, 4, 13, 3, 26, 'main', [['RAW-CHK-01', 0.24], ['RAW-VEG-01', 0.11], ['RAW-DAI-03', 0.04]]],
  ['adana-kebab-plate', 'Grills & Plates', 'Hand-Minced Adana Kebab Plate', 'Knife-minced spiced lamb grilled on flat skewers with sumac onions, charred tomato, and lavash.', 'Regular', 89000, 680, 45, 4, 12, 3, 26, 'main', [['RAW-LAMB-06', 0.24], ['RAW-VEG-01', 0.12], ['RAW-FLR-02', 0.08]]],
  ['jumbo-prawns-lemon', 'Grills & Plates', 'Grilled Jumbo Prawns & Lemon Butter', 'Wood-fire charred tiger prawns glazed in garlic saffron butter with grilled sourdough.', 'Regular', 129000, 490, 41, 2, 11, 2, 20, 'main', [['RAW-SEA-02', 0.22], ['RAW-FRT-01', 0.04], ['RAW-OIL-01', 0.025]]],

  // 5. Pasta & Risotto (6 new plates)
  ['black-truffle-tagliatelle', 'Pasta & Risotto', 'Black Truffle Tagliatelle', 'Handmade egg tagliatelle folded into aged parmesan emulsion and freshly shaved black truffle.', 'Regular', 89000, 670, 22, 4, 11, 3, 24, 'main', [['RAW-PST-01', 0.16], ['RAW-DAI-04', 0.06], ['RAW-TRF-01', 0.02]]],
  ['short-rib-pappardelle', 'Pasta & Risotto', 'Braised Short Rib Pappardelle', 'Wide ribbon pasta tossed in 8-hour red-wine braised beef ragu and crispy rosemary.', 'Regular', 86000, 740, 34, 4, 12, 3, 24, 'main', [['RAW-PST-01', 0.16], ['RAW-BRK-03', 0.16], ['RAW-DAI-04', 0.04]]],
  ['saffron-mushroom-risotto', 'Pasta & Risotto', 'Saffron & Wild Mushroom Risotto', 'Creamy Acquerello arborio risotto infused with saffron threads and roasted porcini mushrooms.', 'Regular', 76000, 610, 16, 5, 14, 2, 24, 'main', [['RAW-PST-01', 0.15], ['RAW-TRF-01', 0.05], ['RAW-DAI-04', 0.05]]],
  ['spicy-burrata-rigatoni', 'Pasta & Risotto', 'Spicy Burrata Rigatoni', 'Bronze-die rigatoni in Calabrian chili tomato vodka sauce topped with whole creamy burrata.', 'Regular', 68000, 660, 24, 5, 11, 3, 28, 'main', [['RAW-PST-01', 0.16], ['RAW-DAI-03', 0.12], ['RAW-VEG-01', 0.1]]],
  ['tiger-prawn-linguine', 'Pasta & Risotto', 'Bosphorus Tiger Prawn Linguine', 'Silky linguine with seared tiger prawns, heirloom cherry tomatoes, white wine, and chili oil.', 'Regular', 94000, 640, 35, 4, 12, 2, 22, 'main', [['RAW-PST-01', 0.16], ['RAW-SEA-02', 0.16], ['RAW-VEG-01', 0.08]]],
  ['pistachio-pesto-trofie', 'Pasta & Risotto', 'Pistachio & Basil Pesto Trofie', 'Hand-rolled trofie pasta tossed with toasted Gaziantep pistachio pesto, basil, and pecorino.', 'Regular', 64000, 620, 21, 5, 10, 3, 28, 'main', [['RAW-PST-01', 0.16], ['RAW-PAT-01', 0.04], ['RAW-OIL-01', 0.025]]],

  // 6. Appetizers (2 existing + 5 new = 7 plates)
  ['truffle-beef-carpaccio', 'Appetizers', 'Truffle Beef Carpaccio', 'Paper-thin prime beef tenderloin with shaved parmesan, caper berries, arugula, and truffle vinaigrette.', 'Regular', 64000, 340, 26, 2, 5, 4, 24, 'extra', [['RAW-BEEF-05', 0.12], ['RAW-DAI-04', 0.03], ['RAW-TRF-01', 0.01]]],
  ['burrata-heirloom-tomato', 'Appetizers', 'Creamy Burrata & Heirloom Tomato', 'Chilled Pugliese burrata with sun-ripened heirloom tomatoes, aged balsamic, and basil oil.', 'Regular', 52000, 410, 18, 3, 4, 4, 26, 'extra', [['RAW-DAI-03', 0.15], ['RAW-VEG-01', 0.14], ['RAW-OIL-01', 0.02]]],
  ['smoked-baba-ghanoush', 'Appetizers', 'Smoked Baba Ghanoush & Pita', 'Charcoal-roasted eggplant whip with tahini, pomegranate jewels, olive oil, and warm flatbread.', 'Regular', 34000, 290, 7, 7, 4, 4, 30, 'extra', [['RAW-VEG-01', 0.18], ['RAW-OIL-01', 0.025], ['RAW-FLR-02', 0.06]]],
  ['crispy-calamari-saffron', 'Appetizers', 'Crispy Calamari & Saffron Aioli', 'Lightly dusted Aegean calamari rings served crisp with charred lemon and saffron garlic aioli.', 'Regular', 59000, 440, 24, 2, 7, 3, 24, 'extra', [['RAW-SEA-02', 0.18], ['RAW-FLR-02', 0.04], ['RAW-OIL-01', 0.03]]],
  ['hummus-spiced-lamb', 'Appetizers', 'Warm Hummus with Spiced Lamb', 'Velvety chickpea hummus crowned with pine-nut spiced lamb tenderloin and browned butter.', 'Regular', 49000, 480, 22, 6, 6, 3, 26, 'extra', [['RAW-LAMB-06', 0.1], ['RAW-GRN-01', 0.1], ['RAW-OIL-01', 0.02]]],

  // 7. Salads (6 new plates)
  ['aegean-avocado-burrata', 'Salads', 'Aegean Avocado & Burrata Salad', 'Creamy avocado, fresh burrata, baby greens, cucumber ribbons, and citrus olive oil dressing.', 'Regular', 54000, 460, 16, 9, 5, 4, 28, 'side', [['RAW-VEG-02', 0.12], ['RAW-DAI-03', 0.12], ['RAW-VEG-01', 0.12]]],
  ['chicken-caesar-royale', 'Salads', 'Chargrilled Chicken Caesar Royale', 'Crisp baby gem hearts, charcoal chicken breast, sourdough croutons, and 24-month parmesan.', 'Regular', 56000, 510, 36, 4, 6, 4, 28, 'side', [['RAW-CHK-01', 0.16], ['RAW-VEG-01', 0.14], ['RAW-DAI-04', 0.04]]],
  ['beetroot-goat-cheese', 'Salads', 'Roasted Beetroot & Goat Cheese', 'Honey-roasted heirloom beets, whipped goat cheese, candied walnuts, and wild arugula.', 'Regular', 48000, 390, 13, 8, 5, 4, 26, 'side', [['RAW-VEG-01', 0.18], ['RAW-DAI-04', 0.09], ['RAW-OIL-01', 0.02]]],
  ['quinoa-pomegranate-bowl', 'Salads', 'Quinoa, Pomegranate & Halloumi', 'Tri-color quinoa, grilled halloumi, ruby pomegranate, fresh mint, and tahini lemon glaze.', 'Regular', 51000, 470, 19, 9, 6, 4, 28, 'side', [['RAW-GRN-01', 0.12], ['RAW-DAI-02', 0.1], ['RAW-FRT-01', 0.06]]],
  ['bosphorus-salmon-greens', 'Salads', 'Bosphorus Grilled Salmon Greens', 'Warm herb-grilled salmon over fennel, avocado, tender greens, and Meyer lemon vinaigrette.', 'Regular', 69000, 520, 34, 7, 9, 3, 22, 'side', [['RAW-SEA-01', 0.18], ['RAW-VEG-01', 0.14], ['RAW-VEG-02', 0.08]]],
  ['crispy-duck-fig-salad', 'Salads', 'Crispy Duck & Fig Arugula Salad', 'Confit duck breast slices, fresh Anatolian figs, wild rocket, and aged balsamic reduction.', 'Regular', 72000, 540, 31, 6, 9, 3, 20, 'side', [['RAW-PLTY-07', 0.16], ['RAW-VEG-01', 0.12], ['RAW-FRT-01', 0.06]]],

  // 8. Sides (2 existing + 4 new = 6 plates)
  ['truffle-parmesan-fries', 'Sides', 'Truffle Parmesan Pommes Frites', 'Hand-cut crispy fries tossed in black truffle oil, aged parmesan shavings, and flat-leaf parsley.', 'Regular', 34000, 460, 10, 4, 5, 4, 34, 'side', [['RAW-VEG-01', 0.22], ['RAW-TRF-01', 0.01], ['RAW-DAI-04', 0.03]]],
  ['chargrilled-broccolini', 'Sides', 'Chargrilled Broccolini & Almond', 'Wood-charred broccolini dressed with browned butter, toasted almond flakes, and lemon zest.', 'Regular', 29000, 210, 7, 6, 5, 4, 30, 'side', [['RAW-VEG-01', 0.18], ['RAW-OIL-01', 0.02]]],
  ['zaatar-baby-potatoes', 'Sides', 'Roasted Baby Potatoes & Zaatar', 'Smashed golden baby potatoes roasted crisp with wild thyme zaatar and garlic yogurt dip.', 'Regular', 27000, 310, 6, 5, 6, 4, 32, 'side', [['RAW-VEG-01', 0.22], ['RAW-OIL-01', 0.02]]],
  ['smoked-potato-puree', 'Sides', 'Creamy Smoked Potato Puree', 'Silky butter-whipped potato puree scented with woodsmoke and chives.', 'Regular', 26000, 290, 5, 3, 4, 4, 34, 'side', [['RAW-VEG-01', 0.2], ['RAW-DAI-03', 0.04]]],

  // 9. Patisserie (6 new plates)
  ['san-sebastian-cheesecake', 'Patisserie', 'San Sebastian Burnt Cheesecake', 'Caramelized Basque-style crust with molten vanilla cream center and warm Valrhona chocolate pour.', 'Slice', 48000, 520, 10, 1, 3, 5, 24, 'extra', [['RAW-DAI-03', 0.14], ['RAW-PAT-02', 0.05]]],
  ['pistachio-kunefe', 'Patisserie', 'Warm Gaziantep Pistachio Kunefe', 'Crisp golden kadayif threads layered with melted unsalted cheese, citrus syrup, and crushed pistachio.', 'Regular', 52000, 590, 13, 3, 8, 3, 22, 'extra', [['RAW-PAT-01', 0.08], ['RAW-DAI-02', 0.09]]],
  ['valrhona-chocolate-fondant', 'Patisserie', 'Valrhona Chocolate Fondant', 'Warm 70% dark chocolate lava cake served alongside Madagascar vanilla bean gelato.', 'Regular', 54000, 560, 9, 4, 10, 3, 20, 'extra', [['RAW-PAT-02', 0.1], ['RAW-FLR-02', 0.04]]],
  ['saffron-creme-brulee', 'Patisserie', 'Saffron & Rosewater Creme Brulee', 'Silky saffron custard beneath a caramelized glass sugar crust perfumed with Damascus rose.', 'Regular', 42000, 390, 6, 0, 4, 5, 24, 'extra', [['RAW-PAT-02', 0.06], ['RAW-PAT-03', 0.015]]],
  ['baklava-mille-feuille', 'Patisserie', 'Caramelized Baklava Mille-Feuille', 'Crisp phyllo pastry stacked with pistachio diplomat cream, honey glaze, and orange blossom.', 'Regular', 46000, 470, 9, 3, 4, 4, 24, 'extra', [['RAW-PAT-01', 0.09], ['RAW-PAT-02', 0.04]]],
  ['espresso-tiramisu', 'Patisserie', 'Espresso Mascarpone Tiramisu', 'Single-origin espresso-soaked savoiardi layered with whipped mascarpone and dark cocoa dust.', 'Regular', 44000, 430, 8, 1, 3, 5, 26, 'extra', [['RAW-DAI-03', 0.1], ['RAW-PAT-03', 0.03]]],

  // 10. Drinks & Soft Drinks (2 existing + 8 new = 10 drinks)
  ['coca-cola-classic', 'Drinks', 'Coca-Cola Classic', 'Chilled glass bottle served over crystal ice with a fresh lemon wheel.', '330ml', 16500, 140, 0, 0, 1, 10, 80, 'drink', [['RAW-BEV-01', 1]]],
  ['coca-cola-zero', 'Drinks', 'Coca-Cola Zero Sugar', 'Crisp zero-sugar cola served chilled with citrus twist.', '330ml', 16500, 0, 0, 0, 1, 10, 80, 'drink', [['RAW-BEV-01', 1]]],
  ['sprite-lemon-lime', 'Drinks', 'Sprite Lemon-Lime', 'Sparkling lemon-lime soft drink served ice cold with fresh mint sprig.', '330ml', 16000, 130, 0, 0, 1, 10, 70, 'drink', [['RAW-BEV-01', 1]]],
  ['fanta-orange', 'Drinks', 'Fanta Orange', 'Refreshing sparkling orange soda served chilled over clear ice.', '330ml', 16000, 150, 0, 0, 1, 10, 70, 'drink', [['RAW-BEV-01', 1]]],
  ['uludag-gazoz', 'Drinks', 'Uludag Premium Gazoz', 'Iconic Turkish sparkling citrus gazoz chilled and garnished with lime.', '250ml', 15000, 115, 0, 0, 1, 10, 80, 'drink', [['RAW-BEV-01', 1]]],
  ['san-pellegrino', 'Drinks', 'San Pellegrino Sparkling Water', 'Chilled Italian sparkling mineral water bottle for the table.', '750ml', 24000, 0, 0, 0, 1, 10, 60, 'drink', [['RAW-BEV-02', 1]]],
  ['pomegranate-hibiscus', 'Drinks', 'Pomegranate & Hibiscus Cooler', 'Cold-steeped hibiscus blossoms, ruby pomegranate juice, lime, and sparkling soda.', 'Regular', 26000, 120, 0, 1, 2, 6, 45, 'drink', [['RAW-BEV-03', 0.18], ['RAW-FRT-01', 0.04]]],
  ['valencia-orange-juice', 'Drinks', 'Freshly Pressed Valencia Orange', '100% cold-pressed seasonal Valencia oranges served chilled.', '300ml', 25000, 135, 2, 1, 2, 6, 45, 'drink', [['RAW-BEV-03', 0.25]]]
];

// Craft Bases: 10 styles × 5 bases each = 50 craft base options
// (The 6 original craft keys stay as item 1 in their style; we add 4 new bases to each of those 6 styles, plus 5 each to the 4 new styles)
const CRAFT_BASE_DISHES = [
  // wrap-sandwich (1 existing + 4 new = 5)
  ['whole-wheat-lavash-wrap', 'Sandwiches', 'Whole-Wheat Lavash Wrap', 'Thin stone-baked whole-wheat lavash folded warm to order.', 'Regular', 41000, 410, 18, 7, 8, 6, 30, 'wrap-sandwich', [['RAW-FLR-02', 0.12], ['RAW-VEG-01', 0.06]]],
  ['herb-spinach-wrap', 'Sandwiches', 'Spinach & Herb Tortilla Wrap', 'Vibrant green tortilla infused with baby spinach and garden herbs.', 'Regular', 43000, 420, 19, 6, 8, 6, 30, 'wrap-sandwich', [['RAW-FLR-02', 0.12], ['RAW-VEG-01', 0.07]]],
  ['gluten-free-wrap', 'Sandwiches', 'Chickpea & Chia Flatbread Wrap', 'Protein-rich gluten-free flatbread pressed warm on the griddle.', 'Regular', 47000, 390, 20, 8, 8, 6, 25, 'wrap-sandwich', [['RAW-GRN-01', 0.12]]],
  ['crispy-sourdough-wrap', 'Sandwiches', 'Charred Sourdough Durum', 'Crispy toasted sourdough durum brushed with garlic herb butter.', 'Regular', 46000, 460, 21, 5, 9, 6, 28, 'wrap-sandwich', [['RAW-FLR-02', 0.14], ['RAW-OIL-01', 0.015]]],

  // burger (1 existing + 4 new = 5)
  ['sesame-potato-bun', 'Burgers', 'Toasted Potato Sesame Burger', 'Pillow-soft potato bun glazed with toasted white and black sesame.', 'Regular', 52000, 580, 29, 3, 10, 5, 30, 'burger', [['RAW-BRD-03', 1], ['RAW-BEEF-05', 0.14]]],
  ['pretzel-craft-burger', 'Burgers', 'Bavarian Pretzel Craft Burger', 'Deeply caramelized sea-salted pretzel bun built for bold sauces.', 'Regular', 56000, 620, 31, 3, 10, 5, 28, 'burger', [['RAW-BRD-03', 1], ['RAW-BEEF-05', 0.14]]],
  ['black-charcoal-burger', 'Burgers', 'Activated Charcoal Brioche Burger', 'Signature jet-black brioche bun ready for luxury truffle pairings.', 'Regular', 59000, 600, 30, 4, 10, 5, 26, 'burger', [['RAW-BRD-03', 1], ['RAW-BEEF-05', 0.15]]],
  ['lettuce-cloud-burger', 'Burgers', 'Crisp Romaine Low-Carb Burger', 'Chilled crisp gem lettuce wrap keeping all the flavor without the bun.', 'Regular', 49000, 380, 28, 5, 9, 5, 28, 'burger', [['RAW-VEG-01', 0.12], ['RAW-BEEF-05', 0.14]]],

  // shawarma (1 existing + 4 new = 5)
  ['saj-crispy-shawarma', 'Sandwiches', 'Crispy Saj Flatbread Shawarma', 'Paper-thin saj bread griddled golden and crisp around your fillings.', 'Regular', 49000, 510, 29, 3, 8, 6, 30, 'shawarma', [['RAW-FLR-02', 0.12], ['RAW-SHW-02', 0.12]]],
  ['pita-pocket-shawarma', 'Sandwiches', 'Artisan Pita Pocket Shawarma', 'Fluffy wood-baked pita pocket stuffed generous with fresh mezze.', 'Regular', 47000, 490, 28, 4, 8, 6, 30, 'shawarma', [['RAW-FLR-02', 0.13], ['RAW-CHK-01', 0.12]]],
  ['arabic-platter-shawarma', 'Sandwiches', 'Sliced Shawarma Box Base', 'Bite-sized toasted shawarma rolls with seasoned fries and dips.', 'Regular', 59000, 680, 34, 4, 9, 5, 26, 'shawarma', [['RAW-FLR-02', 0.15], ['RAW-SHW-02', 0.16]]],
  ['smoked-chili-shawarma', 'Sandwiches', 'Smoked Chili Lavash Shawarma', 'Fiery pepper-brushed lavash wrap ready for bold Levantine heat.', 'Regular', 51000, 520, 30, 4, 8, 6, 28, 'shawarma', [['RAW-FLR-02', 0.12], ['RAW-SHW-02', 0.13]]],

  // noodles-pasta (1 existing + 4 new = 5)
  ['fresh-tagliatelle-base', 'Pasta & Risotto', 'Fresh Egg Tagliatelle Base', 'Silky hand-cut egg ribbons tossed in cultured butter and herbs.', 'Regular', 54000, 550, 19, 3, 10, 6, 30, 'noodles-pasta', [['RAW-PST-01', 0.16], ['RAW-OIL-01', 0.015]]],
  ['udon-wok-base', 'Pasta & Risotto', 'Thick Wok Udon Noodle Base', 'Chewy Japanese udon seared hot with ginger-garlic sesame oil.', 'Regular', 56000, 570, 18, 4, 9, 6, 28, 'noodles-pasta', [['RAW-PST-01', 0.17], ['RAW-OIL-01', 0.02]]],
  ['rigatoni-bronze-base', 'Pasta & Risotto', 'Bronze-Die Rigatoni Base', 'Ridged artisan rigatoni designed to hold rich creamy sauces.', 'Regular', 52000, 540, 19, 4, 10, 6, 30, 'noodles-pasta', [['RAW-PST-01', 0.16]]],
  ['black-rice-noodle-base', 'Pasta & Risotto', 'Forbidden Rice Noodle Base', 'Nutty gluten-free black rice noodles steamed light and fragrant.', 'Regular', 58000, 510, 16, 6, 9, 6, 26, 'noodles-pasta', [['RAW-PST-01', 0.16]]],

  // pizza (1 existing + 4 new = 5)
  ['neapolitan-thin-crust', 'Pizza', 'Neapolitan Thin Crust Base', 'Airy leopard-spotted crust baked at 450°C with San Marzano sauce.', 'Medium', 51000, 540, 20, 4, 10, 4, 30, 'pizza', [['RAW-FLR-02', 0.22], ['RAW-VEG-01', 0.08]]],
  ['truffle-white-crust', 'Pizza', 'White Truffle Cream Crust Base', 'Sourdough crust brushed with ricotta cream and black truffle essence.', 'Medium', 59000, 590, 23, 4, 10, 4, 26, 'pizza', [['RAW-FLR-02', 0.22], ['RAW-TRF-01', 0.01], ['RAW-DAI-03', 0.06]]],
  ['wholegrain-spelt-crust', 'Pizza', 'Organic Spelt & Seed Crust Base', 'Nutty heritage spelt dough dusted with toasted flax and sesame.', 'Medium', 55000, 520, 22, 8, 10, 4, 26, 'pizza', [['RAW-FLR-02', 0.22], ['RAW-GRN-01', 0.05]]],
  ['roman-pinsa-crust', 'Pizza', 'Crispy Roman Pinsa Base', 'Oval high-hydration pinsa dough—cloud-light inside and shattering crisp.', 'Medium', 57000, 550, 21, 5, 11, 4, 26, 'pizza', [['RAW-FLR-02', 0.24], ['RAW-OIL-01', 0.02]]],

  // plate (1 existing + 4 new = 5)
  ['saffron-rice-platter', 'Grills & Plates', 'Saffron Basmati Grill Plate', 'Fluffy saffron-infused basmati rice with charred tomato and herbs.', 'Regular', 64000, 610, 32, 4, 11, 5, 28, 'plate', [['RAW-PST-01', 0.14], ['RAW-CHK-01', 0.12]]],
  ['smoked-mash-platter', 'Grills & Plates', 'Smoked Potato Puree Plate', 'Velvety woodsmoke potato puree paired with grilled seasonal vegetables.', 'Regular', 66000, 600, 30, 5, 11, 5, 26, 'plate', [['RAW-VEG-01', 0.18], ['RAW-DAI-03', 0.05]]],
  ['bulgur-pilaf-platter', 'Grills & Plates', 'Anatolian Bulgur & Mezze Plate', 'Tomato-braised coarse bulgur with roasted peppers and warm pita.', 'Regular', 61000, 580, 31, 7, 10, 5, 28, 'plate', [['RAW-GRN-01', 0.14], ['RAW-VEG-01', 0.1]]],
  ['grilled-veg-keto-plate', 'Grills & Plates', 'Low-Carb Grilled Greens Plate', 'Charred zucchini, asparagus, broccolini, and herb olive oil base.', 'Regular', 63000, 390, 28, 9, 10, 5, 26, 'plate', [['RAW-VEG-01', 0.24], ['RAW-OIL-01', 0.02]]],

  // bowl (5 new = 5)
  ['bosphorus-quinoa-bowl', 'Grills & Plates', 'Bosphorus Quinoa Bowl Base', 'Tri-color quinoa, roasted chickpeas, cucumber, and fresh herbs.', 'Regular', 49000, 440, 16, 8, 8, 6, 30, 'bowl', [['RAW-GRN-01', 0.14], ['RAW-VEG-01', 0.08]]],
  ['jasmine-coconut-bowl', 'Grills & Plates', 'Fragrant Jasmine Rice Bowl', 'Steamed jasmine rice finished with scallion, lime zest, and sesame.', 'Regular', 46000, 460, 10, 3, 8, 6, 30, 'bowl', [['RAW-PST-01', 0.15]]],
  ['wild-rice-harvest-bowl', 'Grills & Plates', 'Wild Rice & Harvest Bowl', 'Nutty wild rice blend with roasted squash, seeds, and parsley oil.', 'Regular', 51000, 450, 12, 7, 9, 6, 28, 'bowl', [['RAW-GRN-01', 0.14], ['RAW-VEG-01', 0.09]]],
  ['warm-farro-med-bowl', 'Grills & Plates', 'Mediterranean Farro Bowl', 'Chewy Tuscan farro tossed with sun-dried tomato and lemon zest.', 'Regular', 52000, 470, 15, 7, 9, 6, 28, 'bowl', [['RAW-GRN-01', 0.15], ['RAW-OIL-01', 0.02]]],
  ['cauliflower-rice-bowl', 'Grills & Plates', 'Herbed Cauliflower Rice Bowl', 'Light roasted cauliflower rice with fresh dill, mint, and citrus.', 'Regular', 47000, 220, 8, 7, 8, 6, 28, 'bowl', [['RAW-VEG-01', 0.22]]],

  // pide-flatbread (5 new = 5)
  ['black-sea-pide-base', 'Pizza', 'Black Sea Butter Pide Base', 'Hand-shaped boat crust brushed with cultured Trabzon butter.', 'Regular', 52000, 560, 20, 4, 11, 4, 28, 'pide-flatbread', [['RAW-FLR-02', 0.22], ['RAW-DAI-01', 0.08]]],
  ['kashar-sealed-pide', 'Pizza', 'Kars Kashar Stuffed-Edge Pide', 'Pide dough with molten aged kashar cheese baked into every crust.', 'Regular', 58000, 650, 26, 4, 12, 4, 26, 'pide-flatbread', [['RAW-FLR-02', 0.22], ['RAW-DAI-01', 0.13]]],
  ['lahmacun-thin-base', 'Pizza', 'Stone-Crisp Lahmacun Flatbread', 'Ultra-thin crispy round flatbread brushed with spiced tomato herb paste.', 'Regular', 45000, 420, 16, 4, 9, 5, 30, 'pide-flatbread', [['RAW-FLR-02', 0.18], ['RAW-VEG-01', 0.09]]],
  ['garlic-herb-flatbread', 'Pizza', 'Roasted Garlic & Rosemary Pide', 'Blistered oval flatbread finished with flaky sea salt and herb oil.', 'Regular', 48000, 470, 15, 4, 9, 5, 30, 'pide-flatbread', [['RAW-FLR-02', 0.2], ['RAW-OIL-01', 0.025]]],
  ['wholewheat-anatolian-pide', 'Pizza', 'Wholegrain Einkorn Pide Base', 'Ancient Anatolian einkorn wheat pide with earthy roasted aroma.', 'Regular', 54000, 510, 21, 7, 11, 4, 26, 'pide-flatbread', [['RAW-FLR-02', 0.2], ['RAW-GRN-01', 0.05]]],

  // salad-bowl (5 new = 5)
  ['aegean-greens-base', 'Salads', 'Aegean Baby Greens Base', 'Crisp rocket, baby spinach, cucumber ribbons, and garden dill.', 'Regular', 39000, 110, 5, 5, 4, 6, 35, 'salad-bowl', [['RAW-VEG-01', 0.18]]],
  ['crispy-romaine-base', 'Salads', 'Baby Gem & Romaine Crunch', 'Chilled crisp hearts of romaine ready for classic Caesar builds.', 'Regular', 39000, 95, 4, 4, 4, 6, 35, 'salad-bowl', [['RAW-VEG-01', 0.18]]],
  ['kale-quinoa-base', 'Salads', 'Massaged Kale & Quinoa Base', 'Lemon-massaged Tuscan kale tossed with tri-color quinoa.', 'Regular', 44000, 210, 9, 7, 5, 6, 32, 'salad-bowl', [['RAW-VEG-01', 0.14], ['RAW-GRN-01', 0.08]]],
  ['roasted-squash-salad-base', 'Salads', 'Warm Roasted Veggie Salad Base', 'Caramelized sweet squash, zucchini, and wild herbs over arugula.', 'Regular', 45000, 230, 6, 7, 6, 6, 30, 'salad-bowl', [['RAW-VEG-01', 0.22], ['RAW-OIL-01', 0.02]]],
  ['asian-cabbage-slaw-base', 'Salads', 'Crisp Sesame Slaw Base', 'Shredded red cabbage, carrot ribbons, edamame, and scallion.', 'Regular', 42000, 165, 6, 6, 4, 6, 32, 'salad-bowl', [['RAW-VEG-01', 0.18]]],

  // panino (5 new = 5)
  ['ciabatta-panino-base', 'Sandwiches', 'Pressed Italian Ciabatta Panino', 'Crusty olive-oil ciabatta pressed crisp and golden on cast iron.', 'Regular', 46000, 440, 16, 3, 7, 6, 30, 'panino', [['RAW-BRD-03', 1], ['RAW-OIL-01', 0.015]]],
  ['rosemary-focaccia-panino', 'Sandwiches', 'Rosemary Focaccia Melt Base', 'Fluffy house-baked focaccia toasted warm for rich cheese melts.', 'Regular', 49000, 480, 17, 4, 7, 6, 30, 'panino', [['RAW-BRD-03', 1], ['RAW-OIL-01', 0.02]]],
  ['country-sourdough-toast', 'Sandwiches', 'Country Sourdough Tartine Base', 'Thick-cut naturally leavened sourdough toasted in browned butter.', 'Regular', 45000, 420, 15, 4, 6, 6, 30, 'panino', [['RAW-BRD-03', 1]]],
  ['brioche-toastie-base', 'Sandwiches', 'Flaky Brioche Toastie Base', 'Rich golden brioche sliced thick for sweet-or-savory artisan melts.', 'Regular', 47000, 490, 16, 3, 6, 6, 28, 'panino', [['RAW-BRD-03', 1]]],
  ['seeded-rye-panino', 'Sandwiches', 'Nordic Seeded Rye Panino', 'Hearty dark seeded rye bread grilled crisp for smoked proteins.', 'Regular', 48000, 430, 17, 7, 7, 6, 28, 'panino', [['RAW-BRD-03', 1], ['RAW-GRN-01', 0.04]]]
];

// Additional luxury craft ingredients mapped across all 10 craft styles
// [name, price, calories, protein_g, fiber_g, section, minutes, craft_bases, recipeSku, qty]
const NEW_CRAFT_ADDONS = [
  ['Seared Aegean Sea Bass Cubes', 29000, 150, 26, 0, 'protein', 3, ['bowl', 'salad-bowl', 'plate'], 'RAW-SEA-01', 0.1],
  ['Smoked Salmon Ribbons', 28000, 165, 22, 0, 'protein', 0, ['salad-bowl', 'bowl', 'panino', 'wrap-sandwich'], 'RAW-SEA-01', 0.09],
  ['Spiced Adana Lamb Crumble', 24000, 230, 24, 0, 'protein', 3, ['pide-flatbread', 'bowl', 'plate', 'shawarma'], 'RAW-LAMB-06', 0.1],
  ['Roast Turkey Breast Slices', 19500, 145, 26, 0, 'protein', 1, ['panino', 'wrap-sandwich', 'salad-bowl'], 'RAW-PLTY-07', 0.1],
  ['Confit Duck Shreds', 28500, 215, 22, 0, 'protein', 2, ['salad-bowl', 'panino', 'pizza', 'noodles-pasta'], 'RAW-PLTY-07', 0.1],
  ['Cured Kayseri Pastirma', 24000, 170, 24, 0, 'protein', 0, ['pide-flatbread', 'panino', 'pizza'], 'RAW-BRK-03', 0.08],
  ['Organic Soft-Boiled Egg', 9500, 110, 9, 0, 'protein', 1, ['bowl', 'salad-bowl', 'pide-flatbread'], 'RAW-DAI-03', 0.05],
  ['Fresh Pugliese Burrata Ball', 26000, 240, 14, 0, 'cheese', 0, ['pizza', 'pide-flatbread', 'salad-bowl', 'noodles-pasta', 'panino'], 'RAW-DAI-03', 0.1],
  ['Aged Kars Kashar Cheese', 15500, 130, 9, 0, 'cheese', 0, ['pide-flatbread', 'panino', 'burger', 'wrap-sandwich'], 'RAW-DAI-01', 0.05],
  ['Whipped Aegean Goat Cheese', 16500, 120, 8, 0, 'cheese', 0, ['salad-bowl', 'bowl', 'panino', 'pide-flatbread'], 'RAW-DAI-04', 0.05],
  ['Swiss Gruyere Melt', 17500, 135, 10, 0, 'cheese', 0, ['burger', 'panino', 'noodles-pasta'], 'RAW-DAI-03', 0.05],
  ['Shaved Black Truffle', 34000, 15, 1, 1, 'extra', 0, ['pizza', 'noodles-pasta', 'burger', 'panino', 'plate', 'pide-flatbread'], 'RAW-TRF-01', 0.01],
  ['Roasted Porcini Mushrooms', 15500, 45, 4, 3, 'veggie', 1, ['pide-flatbread', 'noodles-pasta', 'panino', 'bowl', 'pizza'], 'RAW-TRF-01', 0.04],
  ['Heirloom Cherry Tomatoes', 9500, 25, 1, 2, 'veggie', 0, ['salad-bowl', 'bowl', 'pide-flatbread', 'panino', 'pizza'], 'RAW-VEG-01', 0.06],
  ['Charred Broccolini Florets', 11000, 35, 3, 4, 'veggie', 1, ['bowl', 'plate', 'salad-bowl', 'noodles-pasta'], 'RAW-VEG-01', 0.07],
  ['Fresh Avocado Fan', 14500, 115, 2, 5, 'veggie', 0, ['bowl', 'salad-bowl', 'wrap-sandwich', 'panino', 'burger'], 'RAW-VEG-02', 0.06],
  ['Ruby Pomegranate Jewels', 9500, 40, 1, 2, 'veggie', 0, ['salad-bowl', 'bowl', 'shawarma', 'plate'], 'RAW-FRT-01', 0.04],
  ['Caramelized Anatolian Figs', 13500, 75, 1, 3, 'veggie', 0, ['salad-bowl', 'panino', 'pizza', 'pide-flatbread'], 'RAW-FRT-01', 0.04],
  ['Crushed Gaziantep Pistachios', 14000, 120, 4, 3, 'extra', 0, ['salad-bowl', 'bowl', 'pide-flatbread', 'plate', 'noodles-pasta'], 'RAW-PAT-01', 0.025],
  ['Toasted Pine Nuts', 13500, 115, 3, 2, 'extra', 0, ['salad-bowl', 'bowl', 'noodles-pasta', 'pide-flatbread', 'pizza'], 'RAW-PAT-01', 0.02],
  ['Crispy Shallot Crunch', 8000, 75, 1, 1, 'extra', 0, ['burger', 'bowl', 'salad-bowl', 'noodles-pasta', 'shawarma'], 'RAW-VEG-02', 0.03],
  ['White Truffle Aioli', 12000, 110, 0, 0, 'sauce', 0, ['panino', 'burger', 'wrap-sandwich', 'plate', 'pide-flatbread'], 'RAW-TRF-01', 0.01],
  ['Pomegranate Molasses Glaze', 8500, 55, 0, 0, 'sauce', 0, ['salad-bowl', 'bowl', 'shawarma', 'plate', 'pide-flatbread'], 'RAW-FRT-01', 0.03],
  ['Aged Balsamic & Basil Oil', 8500, 70, 0, 0, 'sauce', 0, ['salad-bowl', 'panino', 'pizza', 'bowl'], 'RAW-OIL-01', 0.02],
  ['Yuzu Citrus Vinaigrette', 9500, 60, 0, 0, 'sauce', 0, ['salad-bowl', 'bowl', 'plate'], 'RAW-FRT-01', 0.03]
];

// Price updates for existing craft addons -> Istanbul fine-dining scale
const EXISTING_ADDON_PRICE_UPDATES = [
  ['Extra Buffalo Mozzarella', 16500],
  ['Avocado & Chickpea Topping', 14000],
  ['Charred Herb Chicken Boost', 22000],
  ['Roasted Garlic Aioli', 7500],
  ['Grilled Chicken Breast', 19500],
  ['Beef Shawarma Strips', 24000],
  ['Crispy Chicken Tender', 21000],
  ['Smoked Beef Brisket', 26000],
  ['Aged Cheddar Slice', 11000],
  ['Caramelized Onions & Pickles', 8000],
  ['Fresh Arugula & Tomato', 8000],
  ['Truffle Mayo', 11500],
  ['Spicy Harissa Glaze', 8500],
  ['Double Smash Beef Patty', 25000],
  ['Smoky Burger Sauce', 8000],
  ['Sharp Wrap Cheddar', 11000],
  ['Marinated Chicken Shawarma', 21000],
  ['Grilled Halloumi Cubes', 16000],
  ['Pickled Turnips & Sumac Onions', 8000],
  ['Toum Garlic Cream', 8500],
  ['Seared Garlic Shrimp', 28000],
  ['Aged Parmesan Shavings', 13500],
  ['Sauteed Wild Mushrooms', 12000],
  ['Creamy Alfredo Pesto', 11500],
  ['Arrabbiata Chili Sauce', 9500],
  ['Beef Pepperoni Slices', 21000],
  ['Roasted Chicken Pesto Strips', 21500],
  ['Kalamata Olives & Sweet Basil', 9000],
  ['Chili Honey Drizzle', 9500],
  ['Chargrilled Ribeye Strips', 31000],
  ['Herb Lemon Chicken Skewers', 22000],
  ['Feta & Zaatar Crumble', 13000],
  ['Tahini Lemon Dressing', 8000]
];

// Default recipe links for the initial 18 kitchen.sql dishes & 12 original craft bases
const INITIAL_VARIANT_RECIPES = [
  ['chicken-sandwich', [['RAW-BRD-03', 1], ['RAW-CHK-01', 0.16], ['RAW-VEG-01', 0.06]]],
  ['crispy-fries', [['RAW-VEG-01', 0.22], ['RAW-OIL-01', 0.03]]],
  ['margherita-pizza', [['RAW-FLR-02', 0.22], ['RAW-DAI-01', 0.12], ['RAW-VEG-01', 0.08]]],
  ['pepperoni-pizza', [['RAW-FLR-02', 0.22], ['RAW-PEP-04', 0.1], ['RAW-DAI-01', 0.12]]],
  ['brisket-melt', [['RAW-BRD-03', 1], ['RAW-BRK-03', 0.16], ['RAW-DAI-01', 0.06]]],
  ['halloumi-bites', [['RAW-DAI-02', 0.14], ['RAW-FRT-01', 0.03]]],
  ['garlic-focaccia', [['RAW-FLR-02', 0.18], ['RAW-OIL-01', 0.03]]],
  ['herb-salad', [['RAW-VEG-01', 0.16], ['RAW-OIL-01', 0.02]]],
  ['mint-lemonade', [['RAW-FRT-01', 0.12]]],
  ['peach-iced-tea', [['RAW-FRT-01', 0.1]]],
  ['artisan-wrap', [['RAW-FLR-02', 0.12], ['RAW-VEG-01', 0.05]]],
  ['craft-burger', [['RAW-BRD-03', 1], ['RAW-BEEF-05', 0.14], ['RAW-DAI-01', 0.04]]],
  ['craft-shawarma', [['RAW-FLR-02', 0.12], ['RAW-SHW-02', 0.12]]],
  ['craft-pasta', [['RAW-PST-01', 0.16], ['RAW-OIL-01', 0.015]]],
  ['craft-pizza', [['RAW-FLR-02', 0.22], ['RAW-VEG-01', 0.06]]],
  ['craft-plate', [['RAW-GRN-01', 0.14], ['RAW-VEG-01', 0.1]]]
];

// Default recipe links for existing craft addons
const EXISTING_ADDON_RECIPES = [
  ['Extra Buffalo Mozzarella', 'RAW-DAI-01', 0.05],
  ['Avocado & Chickpea Topping', 'RAW-VEG-02', 0.05],
  ['Charred Herb Chicken Boost', 'RAW-CHK-01', 0.1],
  ['Roasted Garlic Aioli', 'RAW-OIL-01', 0.02],
  ['Grilled Chicken Breast', 'RAW-CHK-01', 0.1],
  ['Beef Shawarma Strips', 'RAW-SHW-02', 0.1],
  ['Crispy Chicken Tender', 'RAW-CHK-01', 0.1],
  ['Smoked Beef Brisket', 'RAW-BRK-03', 0.1],
  ['Aged Cheddar Slice', 'RAW-DAI-01', 0.04],
  ['Caramelized Onions & Pickles', 'RAW-VEG-02', 0.04],
  ['Fresh Arugula & Tomato', 'RAW-VEG-01', 0.05],
  ['Truffle Mayo', 'RAW-TRF-01', 0.01],
  ['Spicy Harissa Glaze', 'RAW-OIL-01', 0.02],
  ['Double Smash Beef Patty', 'RAW-BEEF-05', 0.12],
  ['Smoky Burger Sauce', 'RAW-OIL-01', 0.02],
  ['Sharp Wrap Cheddar', 'RAW-DAI-01', 0.04],
  ['Marinated Chicken Shawarma', 'RAW-CHK-01', 0.1],
  ['Grilled Halloumi Cubes', 'RAW-DAI-02', 0.06],
  ['Pickled Turnips & Sumac Onions', 'RAW-VEG-02', 0.04],
  ['Toum Garlic Cream', 'RAW-OIL-01', 0.02],
  ['Seared Garlic Shrimp', 'RAW-SEA-02', 0.1],
  ['Aged Parmesan Shavings', 'RAW-DAI-04', 0.03],
  ['Sauteed Wild Mushrooms', 'RAW-TRF-01', 0.04],
  ['Creamy Alfredo Pesto', 'RAW-DAI-03', 0.04],
  ['Arrabbiata Chili Sauce', 'RAW-VEG-01', 0.04],
  ['Beef Pepperoni Slices', 'RAW-PEP-04', 0.07],
  ['Roasted Chicken Pesto Strips', 'RAW-CHK-01', 0.1],
  ['Kalamata Olives & Sweet Basil', 'RAW-VEG-01', 0.04],
  ['Chili Honey Drizzle', 'RAW-OIL-01', 0.02],
  ['Chargrilled Ribeye Strips', 'RAW-BEEF-05', 0.12],
  ['Herb Lemon Chicken Skewers', 'RAW-CHK-01', 0.1],
  ['Feta & Zaatar Crumble', 'RAW-DAI-04', 0.04],
  ['Tahini Lemon Dressing', 'RAW-OIL-01', 0.02]
];

export async function ensureIstanbulCatalogSeeded(db) {
  const { rowCount } = await db.query(
    "SELECT 1 FROM app_settings WHERE key = 'seeded_istanbul_catalog_v1'"
  );
  if (rowCount > 0) return;

  // 1. Seed 10 Main Menu Categories, 10 Craft Styles, and 2 extra product types
  for (const [kind, key, label, slug, blurb, defaultRole, defaultCategory, sortOrder] of CATEGORY_SEEDS) {
    await db.query(
      `INSERT INTO menu_categories (kind, key, label, slug, blurb, default_role, default_category, sort_order)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       ON CONFLICT (kind, key) DO UPDATE
         SET sort_order = EXCLUDED.sort_order`,
      [kind, key, label, slug, blurb, defaultRole, defaultCategory, sortOrder]
    );
  }

  // 2. Seed extra raw supplies in inventory_items
  for (const [name, sku, productType, unit, storageQty, reorderLevel] of RAW_SUPPLY_SEEDS) {
    await db.query(
      `INSERT INTO inventory_items (name, sku, product_type, unit, storage_quantity, reorder_level, variant_id)
       VALUES ($1, $2, $3, $4, $5, $6, NULL)
       ON CONFLICT (sku) DO NOTHING`,
      [name, sku, productType, unit, storageQty, reorderLevel]
    );
  }

  // 3. Re-price initial 18 main menu dishes + 12 craft bases to Istanbul luxury fine-dining scale
  for (const [itemKey, size, price] of [...EXISTING_MENU_PRICE_UPDATES, ...EXISTING_CRAFT_PRICE_UPDATES]) {
    const unitCost = Math.round(Number(price) * 0.34);
    await db.query(
      `UPDATE menu_variants
       SET price = $3, unit_cost_minor = $4
       WHERE item_key = $1 AND size = $2 AND deleted_at IS NULL`,
      [itemKey, size, price, unitCost]
    );
  }

  // 4. Insert all new Main Menu dishes (10 categories × 6–10 plates)
  for (const [itemKey, category, name, description, size, price, calories, proteinG, fiberG, minutes, capacity, stock, mealRole] of MAIN_MENU_DISHES) {
    const unitCost = Math.round(Number(price) * 0.34);
    await db.query(
      `INSERT INTO menu_variants (item_key, category, name, description, size, price, unit_cost_minor, calories, protein_g, fiber_g, minutes, capacity, stock, meal_role, craft_base, active)
       SELECT $1::text, $2::text, $3::text, $4::text, $5::text, $6::int, $7::int, $8::int, $9::int, $10::int, $11::int, $12::int, $13::int, $14::text, NULL, true
       WHERE NOT EXISTS (SELECT 1 FROM menu_variants m WHERE m.item_key = $1::text AND m.size = $5::text)`,
      [itemKey, category, name, description, size, price, unitCost, calories, proteinG, fiberG, minutes, capacity, stock, mealRole]
    );
  }

  // 5. Insert all new Craft Bases (10 styles × 5 bases = 50 total)
  for (const [itemKey, category, name, description, size, price, calories, proteinG, fiberG, minutes, capacity, stock, craftBase] of CRAFT_BASE_DISHES) {
    const unitCost = Math.round(Number(price) * 0.34);
    await db.query(
      `INSERT INTO menu_variants (item_key, category, name, description, size, price, unit_cost_minor, calories, protein_g, fiber_g, minutes, capacity, stock, meal_role, craft_base, active)
       SELECT $1::text, $2::text, $3::text, $4::text, $5::text, $6::int, $7::int, $8::int, $9::int, $10::int, $11::int, $12::int, $13::int, 'main', $14::text, true
       WHERE NOT EXISTS (SELECT 1 FROM menu_variants m WHERE m.item_key = $1::text AND m.size = $5::text)`,
      [itemKey, category, name, description, size, price, unitCost, calories, proteinG, fiberG, minutes, capacity, stock, craftBase]
    );
  }

  // 6. Re-price existing craft addons to Istanbul luxury dining scale
  for (const [name, price] of EXISTING_ADDON_PRICE_UPDATES) {
    const unitCost = Math.round(Number(price) * 0.34);
    await db.query(
      `UPDATE menu_addons SET price = $2, unit_cost_minor = $3 WHERE name = $1`,
      [name, price, unitCost]
    );
  }

  // 7. Insert new luxury craft ingredients across all 10 styles
  for (const [name, price, calories, proteinG, fiberG, section, minutes, craftBases] of NEW_CRAFT_ADDONS) {
    const unitCost = Math.round(Number(price) * 0.34);
    await db.query(
      `INSERT INTO menu_addons (name, price, unit_cost_minor, calories, protein_g, fiber_g, section, minutes, craft_bases, active)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::text[], true)
       ON CONFLICT (name) DO NOTHING`,
      [name, price, unitCost, calories, proteinG, fiberG, section, minutes, craftBases]
    );
  }

  // 8. Build SKU -> inventory_item id map and variant/addon maps for auto-recipes
  const [invRes, varRes, addonRes] = await Promise.all([
    db.query('SELECT id, sku FROM inventory_items WHERE variant_id IS NULL AND deleted_at IS NULL'),
    db.query('SELECT id, item_key FROM menu_variants WHERE deleted_at IS NULL'),
    db.query('SELECT id, name FROM menu_addons WHERE deleted_at IS NULL')
  ]);
  const skuToInvId = new Map(invRes.rows.map(r => [r.sku, r.id]));
  const keyToVarIds = new Map();
  for (const v of varRes.rows) {
    if (!keyToVarIds.has(v.item_key)) keyToVarIds.set(v.item_key, []);
    keyToVarIds.get(v.item_key).push(v.id);
  }
  const nameToAddonId = new Map(addonRes.rows.map(a => [a.name, a.id]));

  const linkVariantRecipes = async (itemKey, pairs) => {
    const varIds = keyToVarIds.get(itemKey) ?? [];
    for (const varId of varIds) {
      for (const [sku, qty] of pairs) {
        const invId = skuToInvId.get(sku);
        if (!invId) continue;
        await db.query(
          `INSERT INTO recipe_lines (variant_id, inventory_item_id, quantity)
           VALUES ($1, $2, $3)
           ON CONFLICT (variant_id, inventory_item_id) WHERE variant_id IS NOT NULL DO NOTHING`,
          [varId, invId, qty]
        );
      }
    }
  };

  for (const [itemKey, pairs] of INITIAL_VARIANT_RECIPES) {
    await linkVariantRecipes(itemKey, pairs);
  }
  for (const row of MAIN_MENU_DISHES) {
    await linkVariantRecipes(row[0], row[13]);
  }
  for (const row of CRAFT_BASE_DISHES) {
    await linkVariantRecipes(row[0], row[13]);
  }

  for (const [name, sku, qty] of EXISTING_ADDON_RECIPES) {
    const addonId = nameToAddonId.get(name);
    const invId = skuToInvId.get(sku);
    if (!addonId || !invId) continue;
    await db.query(
      `INSERT INTO recipe_lines (addon_id, inventory_item_id, quantity)
       VALUES ($1, $2, $3)
       ON CONFLICT (addon_id, inventory_item_id) WHERE addon_id IS NOT NULL DO NOTHING`,
      [addonId, invId, qty]
    );
  }
  for (const row of NEW_CRAFT_ADDONS) {
    const addonId = nameToAddonId.get(row[0]);
    const invId = skuToInvId.get(row[8]);
    if (!addonId || !invId) continue;
    await db.query(
      `INSERT INTO recipe_lines (addon_id, inventory_item_id, quantity)
       VALUES ($1, $2, $3)
       ON CONFLICT (addon_id, inventory_item_id) WHERE addon_id IS NOT NULL DO NOTHING`,
      [addonId, invId, row[9]]
    );
  }

  await db.query(
    "INSERT INTO app_settings(key, value) VALUES ('seeded_istanbul_catalog_v1', 'true'::jsonb) ON CONFLICT (key) DO NOTHING"
  );
  console.log('Seeded Istanbul fine-dining 10x10 catalog, soft drinks, raw supplies, and recipes.');
}

const SUPPLY_UNIT_COST_BY_SKU = {
  'RAW-CHK-01': 32000,
  'RAW-SHW-02': 68000,
  'RAW-BRK-03': 78000,
  'RAW-PEP-04': 62000,
  'RAW-BEEF-05': 115000,
  'RAW-LAMB-06': 95000,
  'RAW-PLTY-07': 48000,
  'RAW-SEA-01': 68000,
  'RAW-SEA-02': 89000,
  'RAW-TRF-01': 420000,
  'RAW-VEG-01': 9500,
  'RAW-VEG-02': 18000,
  'RAW-FRT-01': 14000,
  'RAW-DAI-01': 42000,
  'RAW-DAI-02': 48000,
  'RAW-DAI-03': 54000,
  'RAW-DAI-04': 62000,
  'RAW-FLR-02': 6500,
  'RAW-PST-01': 14000,
  'RAW-BRD-03': 2500,
  'RAW-GRN-01': 13000,
  'RAW-OIL-01': 42000,
  'RAW-PAT-01': 92000,
  'RAW-PAT-02': 78000,
  'RAW-PAT-03': 46000,
  'RAW-BEV-01': 3800,
  'RAW-BEV-02': 7500,
  'RAW-BEV-03': 15000
};

export async function ensureSupplyCostsSeeded(db) {
  const { rowCount } = await db.query(
    "SELECT 1 FROM app_settings WHERE key = 'seeded_supply_costs_v1'"
  );
  if (rowCount > 0) return;

  for (const [sku, costMinor] of Object.entries(SUPPLY_UNIT_COST_BY_SKU)) {
    await db.query(
      'UPDATE inventory_items SET unit_cost_minor = $2 WHERE sku = $1 AND variant_id IS NULL AND unit_cost_minor = 0',
      [sku, costMinor]
    );
  }
  await db.query(
    'UPDATE inventory_items SET unit_cost_minor = 15000 WHERE variant_id IS NULL AND unit_cost_minor = 0'
  );
  await db.query(
    "INSERT INTO app_settings(key, value) VALUES ('seeded_supply_costs_v1', 'true'::jsonb) ON CONFLICT (key) DO NOTHING"
  );
}

export async function ensureDietaryTagsSeeded(db) {
  const { rowCount } = await db.query(
    "SELECT 1 FROM app_settings WHERE key = 'seeded_dietary_v3'"
  );
  if (rowCount > 0) return;

  const { rows } = await db.query(
    'SELECT id, item_key, name, category, description, dietary_tags FROM menu_variants WHERE deleted_at IS NULL'
  );

  const byKey = new Map();
  for (const row of rows) {
    const key = row.item_key || String(row.id);
    if (!byKey.has(key)) byKey.set(key, []);
    byKey.get(key).push(row);
  }

  const hasMeatRe = /\b(chicken|beef|lamb|shawarma|brisket|ribeye|tenderloin|kofte|adana|urfa|doner|sujuk|sucuk|pepperoni|sausage|steak|pastrami|pastirma|duck|turkey|kebab|sis|iskender|beyti|shrimp|salmon|seabass|sea bass|tuna|prawn|prawns|calamari|octopus|fish|meat|bresaola|bacon|short rib|ragu)\b/;
  const hasDairyRe = /\b(cheese|mozzarella|cheddar|parmesan|burrata|halloumi|feta|ricotta|cream|creamy|butter|buttermilk|yogurt|labneh|kaymak|milk|tiramisu|cheesecake|brulee|custard|kunefe|fondant|gelato|pizza|pide|alfredo|carbonara|mascarpone|kashar|gorgonzola|gruyere|pecorino|grana|provolone)\b/;
  const hasNutsRe = /\b(pistachio|pistachios|walnut|walnuts|almond|almonds|hazelnut|hazelnuts|pine nut|pine nuts|pesto|baklava|nut|nuts)\b/;
  const hasSpicyRe = /\b(spicy|diavola|harissa|adana|chili|chilli|jalapeno|arrabbiata|buffalo sauce|buffalo wing|hot sauce|isot|urfa|fiery)\b/;
  const hasGlutenRe = /\b(pizza|pide|flatbread|pasta|tagliatelle|pappardelle|rigatoni|linguine|trofie|noodle|noodles|udon|wrap|sandwich|burger|club|bun|bread|toast|toastie|focaccia|ciabatta|sourdough|brioche|lavash|lahmacun|pita|kadayif|phyllo|baklava|crouton|croutons|dough|tiramisu|savoiardi|farro|bulgur|cake|fondant|cheesecake|calamari|dusted|breaded|battered|chicken tender|chicken tenders|pretzel|pinsa|durum)\b/;
  const nonVeganRe = /\b(egg|eggs|brioche|honey|gelato|custard)\b/;

  for (const group of byKey.values()) {
    const combinedText = group
      .map(r => `${r.name ?? ''} ${r.description ?? ''} ${r.category ?? ''}`)
      .join(' ')
      .toLowerCase();
    const isDrink = group.some(r => r.category === 'Drinks');
    const hasMeat = hasMeatRe.test(combinedText);
    const hasDairy = hasDairyRe.test(combinedText);
    const hasNuts = hasNutsRe.test(combinedText);
    const hasSpicy = hasSpicyRe.test(combinedText);
    const hasGluten = hasGlutenRe.test(combinedText);

    const tags = new Set();
    if (isDrink) {
      tags.add('vegan');
      tags.add('gluten_free');
      tags.add('halal');
    } else if (hasMeat) {
      tags.add('halal');
      if (!hasGluten) tags.add('gluten_free');
    } else {
      tags.add('vegetarian');
      if (!hasDairy && !nonVeganRe.test(combinedText)) {
        tags.add('vegan');
      }
      if (!hasGluten) tags.add('gluten_free');
    }
    if (hasDairy && !isDrink) tags.add('contains_dairy');
    if (hasNuts) tags.add('contains_nuts');
    if (hasSpicy) tags.add('spicy');

    const tagArr = Array.from(tags);
    for (const row of group) {
      await db.query('UPDATE menu_variants SET dietary_tags = $2 WHERE id = $1', [row.id, tagArr]);
    }
  }

  await db.query(
    "INSERT INTO app_settings(key, value) VALUES ('seeded_dietary_v3', 'true'::jsonb) ON CONFLICT (key) DO NOTHING"
  );
}

const EXACT_TR_DISH_NAMES = {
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
  'coca-cola classic': 'Coca-Cola Klasik',
  'coca-cola zero sugar': 'Coca-Cola Şekersiz',
  'sprite lemon-lime': 'Sprite Limon-Limet',
  'fanta orange': 'Fanta Portakal',
  'uludag premium gazoz': 'Uludağ Premium Gazoz',
  'artisan craft wrap': 'El Yapımı Özel Dürüm',
  'artisan craft burger': 'El Yapımı Özel Burger',
  'artisan craft shawarma': 'El Yapımı Şavurma',
  'artisan craft pasta': 'El Yapımı Özel Makarna',
  'artisan craft pizza': 'El Yapımı Özel Pizza',
  'artisan craft plate': 'El Yapımı Özel Tabak'
};

const EXACT_TR_DESCRIPTIONS = {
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

const TR_TERM_MAP = [
  ['san marzano tomato', 'San Marzano domatesi'],
  ['fresh buffalo mozzarella', 'taze manda mozzarella'],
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
  ['olive oil', 'zeytinyağı'],
  ['wood-fired', 'Odun Ateşinde'],
  ['charcoal-grilled', 'Kömürde Izgara'],
  ['char-grilled', 'Izgara'],
  ['slow-roasted', 'Fırında Ağır Pişmiş'],
  ['slow-braised', 'Ağır Pişmiş'],
  ['pan-seared', 'Tavada Mühürlenmiş'],
  ['butter-poached', 'Tereyağlı'],
  ['herb-crusted', 'Ot Kaplı'],
  ['hand-tossed', 'El Açması'],
  ['stone-baked', 'Taş Fırın'],
  ['house-made', 'Ev Yapımı'],
  ['grilled', 'ızgara'],
  ['roasted', 'fırınlanmış'],
  ['smoked', 'füme'],
  ['golden', 'altın sarısı'],
  ['crispy', 'çıtır'],
  ['spicy', 'acılı'],
  ['creamy', 'kremalı'],
  ['truffle', 'trüflü'],
  ['classic', 'klasik'],
  ['fresh', 'taze'],
  ['buffalo', 'manda'],
  ['sourdough', 'ekşi mayalı'],
  ['brioche', 'brioche ekmeği'],
  ['rosemary', 'biberiye'],
  ['oregano', 'kekik'],
  ['tomatoes', 'domates'],
  ['tomato', 'domates'],
  ['basil', 'fesleğen'],
  ['cucumber', 'salatalık'],
  ['melted', 'eritilmiş'],
  ['served', 'servis edilir'],
  ['topped', 'süslenir'],
  ['tossed', 'harmanlanır'],
  ['brushed', 'sürülerek'],
  ['over', 'üzerinde'],
  ['on', 'üzerinde'],
  ['in', 'içinde'],
  ['warm', 'sıcak'],
  ['iced', 'soğuk'],
  ['chilled', 'soğutulmuş'],
  ['sparkling', 'gazlı'],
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
  ['octopus', 'Ahtapot'],
  ['calamari', 'Kalamar'],
  ['tuna', 'Ton Balıklı'],
  ['steak', 'Biftek'],
  ['ribeye', 'Antrikot'],
  ['tenderloin', 'Bonfile'],
  ['brisket', 'Dana Döş'],
  ['shawarma', 'Şavurma'],
  ['kebab', 'Kebap'],
  ['kofte', 'Köfte'],
  ['meatballs', 'Köfte'],
  ['sandwich', 'Sandviç'],
  ['wrap', 'Dürüm'],
  ['burger', 'Burger'],
  ['salad', 'Salata'],
  ['soup', 'Çorba'],
  ['pasta', 'Makarna'],
  ['noodles', 'Noodle'],
  ['rice', 'Pilav'],
  ['fries', 'Patates Kızartması'],
  ['potato', 'Patates'],
  ['potatoes', 'Patates'],
  ['mushroom', 'Mantarlı'],
  ['mushrooms', 'Mantarlı'],
  ['garlic', 'Sarımsaklı'],
  ['cheese', 'Peynirli'],
  ['halloumi', 'Hellim'],
  ['mozzarella', 'Mozzarella'],
  ['cheddar', 'Cheddar'],
  ['parmesan', 'Parmesan'],
  ['feta', 'Beyaz Peynir'],
  ['pistachio', 'Antep Fıstıklı'],
  ['walnut', 'Cevizli'],
  ['hazelnut', 'Fındıklı'],
  ['almond', 'Bademli'],
  ['lemonade', 'Limonata'],
  ['iced tea', 'Soğuk Çay'],
  ['tea', 'Çay'],
  ['coffee', 'Kahve'],
  ['water', 'Su'],
  ['juice', 'Meyve Suyu'],
  ['orange', 'Portakallı'],
  ['peach', 'Şeftalili'],
  ['lemon', 'Limonlu'],
  ['mint', 'Naneli'],
  ['apple', 'Elmalı'],
  ['pomegranate', 'Narlı'],
  ['strawberry', 'Çilekli'],
  ['chocolate', 'Çikolatalı'],
  ['vanilla', 'Vanilyalı'],
  ['caramel', 'Karamelli'],
  ['honey', 'Ballı'],
  ['plate', 'Tabak'],
  ['bowl', 'Kase'],
  ['base', 'Tabanı'],
  ['bites', 'Lokmaları'],
  ['strips', 'Şeritleri'],
  ['skewer', 'Şiş'],
  ['skewers', 'Şiş'],
  ['platter', 'Tabağı'],
  ['bread', 'Ekmeği'],
  ['butter', 'Tereyağlı'],
  ['cream', 'Kremalı'],
  ['with', 'ile'],
  ['and', 've']
];

function autoTranslateDishNameTr(name) {
  const key = String(name ?? '').trim().toLowerCase();
  if (!key) return '';
  if (EXACT_TR_DISH_NAMES[key]) return EXACT_TR_DISH_NAMES[key];
  let out = String(name);
  for (const [en, tr] of TR_TERM_MAP) {
    const escaped = en.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    out = out.replace(new RegExp(`\\b${escaped}\\b`, 'gi'), tr);
  }
  return out;
}

const LEAKED_EN_DESC_RE = /\b(tomato|tomatoes|sweet basil|basil|fresh|buffalo|sourdough|stone-baked|brioche|served|topped|tossed|with|and)\b/i;

function autoTranslateDishDescTr(desc) {
  const key = String(desc ?? '').trim().toLowerCase();
  if (!key) return '';
  if (EXACT_TR_DESCRIPTIONS[key]) return EXACT_TR_DESCRIPTIONS[key];
  let out = String(desc);
  for (const [en, tr] of TR_TERM_MAP) {
    const escaped = en.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    out = out.replace(new RegExp(`\\b${escaped}\\b`, 'gi'), tr);
  }
  return out;
}

export async function ensureTurkishCatalogSeeded(db) {
  const { rowCount } = await db.query(
    "SELECT 1 FROM app_settings WHERE key = 'seeded_tr_catalog_v3'"
  );
  if (rowCount > 0) return;

  const { rows } = await db.query(
    "SELECT id, name, description, name_tr, description_tr FROM menu_variants WHERE deleted_at IS NULL"
  );
  for (const row of rows) {
    const nextNameTr = row.name_tr && String(row.name_tr).trim() ? row.name_tr : autoTranslateDishNameTr(row.name);
    const descKey = String(row.description ?? '').trim().toLowerCase();
    const hasExactDesc = Boolean(EXACT_TR_DESCRIPTIONS[descKey]);
    const currentDescTr = row.description_tr ? String(row.description_tr).trim() : '';
    const needsDescUpdate = hasExactDesc || !currentDescTr || LEAKED_EN_DESC_RE.test(currentDescTr);
    const nextDescTr = needsDescUpdate
      ? autoTranslateDishDescTr(row.description)
      : row.description_tr;
    const finalDescTr = nextDescTr === row.description ? (row.description_tr || '') : nextDescTr;
    const finalNameTr = nextNameTr === row.name ? (row.name_tr || '') : nextNameTr;
    if (finalNameTr !== row.name_tr || finalDescTr !== row.description_tr) {
      await db.query(
        'UPDATE menu_variants SET name_tr = $2, description_tr = $3 WHERE id = $1',
        [row.id, finalNameTr, finalDescTr]
      );
    }
  }
  await db.query(
    "INSERT INTO app_settings(key, value) VALUES ('seeded_tr_catalog_v3', 'true'::jsonb) ON CONFLICT (key) DO NOTHING"
  );
}
