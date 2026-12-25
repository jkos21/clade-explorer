import type {
  EvolutionaryJourney,
  EvolutionaryLeap,
  WhosCloserChallenge,
} from '../domain/contracts.ts';

export const EVOLUTIONARY_JOURNEYS: readonly EvolutionaryJourney[] = [
  {
    id: 'water-to-land',
    title: 'Fish Out of Water: The Conquest of Land',
    subtitle:
      "Follow the 100-million-year anatomical revolution that turned fins into fingers and freed vertebrates from the water's edge.",
    eraSpan: '425 – 312 MYA (Silurian to Carboniferous)',
    domain: 'ANIMAL',
    heroTaxonId: 'tiktaalik-roseae',
    stops: [
      {
        taxonId: 'osteichthyes',
        title: 'Bony Foundations & Primitive Lungs',
        narrative:
          'Long before any vertebrate set foot on dry ground, early bony fishes evolved an internal skeleton of hardened endochondral bone and air-filled pouches connected to the gut. In oxygen-starved Devonian waters, gulping air at the surface became a life-saving superpower that pre-adapted fishes for the terrestrial world.',
        highlightQuestion:
          'Did you know lungs actually evolved in bony fishes BEFORE they evolved in land animals, and later became swim bladders in ray-finned fish?',
      },
      {
        taxonId: 'sarcopterygii',
        title: 'The Fleshy Limb Blueprint',
        narrative:
          'Unlike ray-finned fishes whose fins are delicate fans of skin rays, lobe-finned fishes packed stout internal bones and muscles directly into their appendages. Inside those fleshy lobes sat the unmistakable evolutionary precursors of your own humerus, radius, ulna, femur, tibia, and fibula.',
        highlightQuestion:
          'Why did a single basal bone attaching the fin to the shoulder prove so crucial for supporting body weight against gravity?',
      },
      {
        taxonId: 'tetrapodomorpha',
        title: 'Breathing in the Shallows',
        narrative:
          'In tangled Devonian swamp estuaries choked with fallen plants, tetrapodomorph fishes evolved internal nostrils (choanae) and increasingly flexible pectoral joints. Rather than swimming in open ocean, they used muscular fins to push through dense aquatic vegetation and mudflats.',
        highlightQuestion:
          'How did shallow, plant-choked river deltas favor fish that could haul themselves over submerged logs?',
      },
      {
        taxonId: 'tiktaalik-roseae',
        title: 'The Fishapod Push-Up',
        narrative:
          'Discovered in the Canadian Arctic in 2004, Tiktaalik roseae is the ultimate transitional mosaic: a predator with fish scales, gills, and fin webbing, yet equipped with a flat crocodile-like head, a mobile neck, sturdy ribs, and functional wrist bones capable of doing a push-up on mudbanks.',
        highlightQuestion:
          'Why was losing the bony gill cover (operculum) necessary for Tiktaalik to evolve the first true neck?',
      },
      {
        taxonId: 'tetrapoda',
        title: 'Four Limbs and Five Digits',
        narrative:
          'By the Late Devonian (~375 MYA), fin rays vanished completely in favor of discrete, weight-bearing fingers and toes. Reinforced hip and shoulder girdles anchored directly to the spine, allowing early tetrapods to stride across continental landscapes filled with arthropods and primitive plants.',
        highlightQuestion:
          'Even though early tetrapods could walk on land, what reproductive tie still chained them to ponds and streams?',
      },
      {
        taxonId: 'amniota',
        title: 'The Private Pond: The Amniotic Egg',
        narrative:
          "The final shackle to water broke in the Carboniferous when amniotes evolved a self-contained egg with internal fluid membranes—the amnion, chorion, and allantois. Instead of laying jelly-like eggs in ponds like amphibians, amniotes carried their own 'private pond' inside a breathable shell, unlocking the arid interiors of Pangaea.",
        highlightQuestion:
          'How did the amniotic egg trigger the great split between the reptile/bird lineage (Sauropsida) and the mammal lineage (Synapsida)?',
      },
    ],
  },
  {
    id: 'dinosaurs-to-birds',
    title: 'How Dinosaurs Learned to Fly',
    subtitle:
      'Trace the unbroken theropod lineage from Triassic reptiles and feathered raptors to the 10,000 bird species ruling modern skies.',
    eraSpan: '250 MYA – Present (Triassic to Holocene)',
    domain: 'ANIMAL',
    heroTaxonId: 'archaeopteryx-lithographica',
    stops: [
      {
        taxonId: 'archosauria',
        title: 'Rise of the Ruling Reptiles',
        narrative:
          "In the wake of the Permian 'Great Dying' mass extinction, archosaurs emerged with lightweight skulls, deep-socketed teeth, and a revolutionary unidirectional air-sac breathing system. This super-efficient lung architecture pumped oxygen in a continuous one-way loop—a trait still shared by modern birds and crocodilians.",
        highlightQuestion:
          'How could high-altitude bird lungs have originated in Triassic reptiles 250 million years ago?',
      },
      {
        taxonId: 'dinosauria',
        title: 'Standing Tall on Pillar Legs',
        narrative:
          'Dinosaurs revolutionized reptile locomotion by rotating their legs directly underneath their bodies into a vertical pillar stance, enabled by a perforated hip socket. Freed from the side-to-side sprawling gait of lizards, early dinosaurs could run fast and breathe effortlessly at top speed.',
        highlightQuestion:
          'What single hole in the hip socket (acetabulum) lets paleontologists immediately distinguish a dinosaur from any other reptile?',
      },
      {
        taxonId: 'theropoda',
        title: 'Hollow Bones, Wishbones & Protofeathers',
        narrative:
          "Wait—weren't wishbones, hollow bones, and feathers invented for flight? Not at all! Bipedal theropod dinosaurs evolved hollow pneumatic skeletons, three-toed feet, fused collarbones (furcula), and insulating fuzzy protofeathers tens of millions of years before any dinosaur left the ground.",
        highlightQuestion:
          "If early feathers couldn't lift a heavy theropod into the air, what were they originally used for?",
      },
      {
        taxonId: 'velociraptor-mongoliensis',
        title: 'Feathered Raptors of the Gobi',
        narrative:
          'Forget the scaly movie monsters: fossilized ulna bones of Velociraptor preserve rows of quill knobs where large pennaceous wing feathers anchored. Armed with swiveling half-moon wrist bones built for folding wings, dromaeosaurs used their feathered forelimbs for brooding nests, display, and pinning prey.',
        highlightQuestion:
          "How did the 'half-moon' semilunate carpal bone allow both raptors to snatch prey and birds to fold their wings?",
      },
      {
        taxonId: 'archaeopteryx-lithographica',
        title: 'The Bavarian Transitional Icon',
        narrative:
          "Unearthed in 150-million-year-old Solnhofen limestone just two years after Darwin's Origin of Species, Archaeopteryx stunned the world. It combined asymmetrical flight feathers with unmistakably reptilian dinosaur traits: jaws lined with sharp teeth, three clawed wing fingers, and a long bony tail.",
        highlightQuestion:
          "Without Archaeopteryx's feather impressions, why did 19th-century museum curators misidentify one of its skeletons as a small Compsognathus dinosaur?",
      },
      {
        taxonId: 'aves',
        title: 'The Dinosaurs That Survived the Asteroid',
        narrative:
          'When the Chicxulub asteroid struck 66 million years ago, every non-avian dinosaur perished—except toothless, beaked crown birds (Aves). Able to fly to distant refuges and crack hardy dormant seeds with keratinous beaks, avian dinosaurs rebounded to become the most speciose land vertebrates on Earth today.',
        highlightQuestion:
          'Why did having a toothless beak and a seed-grinding gizzard give crown birds a decisive survival edge during the impact winter?',
      },
    ],
  },
  {
    id: 'sloth-odyssey',
    title: 'Titans & Tree-Dwellers: The Sloth Saga',
    subtitle:
      'From elephant-sized Ice Age ground titans and ocean-diving seagrass grazers to the upside-down masters of the rainforest canopy.',
    eraSpan: '65 MYA – Present (Paleocene to Holocene)',
    domain: 'ANIMAL',
    heroTaxonId: 'megatherium-americanum',
    stops: [
      {
        taxonId: 'xenarthra',
        title: "South America's Splendid Isolation",
        narrative:
          "When South America drifted as an island continent after the breakup of Gondwana, an ancient placental lineage called Xenarthra evolved in splendid isolation. Named for their 'strange joints'—extra interlocking lumbar vertebrae that reinforced the lower back—these mammals built a tank-like axial skeleton for digging and heavy lifting.",
        highlightQuestion:
          'How did extra vertebral joints originally evolved for burrowing later help giant ground sloths stand upright?',
      },
      {
        taxonId: 'pilosa',
        title: 'The Clawed Cousins: Sloths & Anteaters',
        narrative:
          'Around 60 million years ago, Xenarthra split into armored armadillos (Cingulata) and the hairy, sickle-clawed order Pilosa. Inside Pilosa, anteaters lost their teeth entirely to slurp ants and termites, while their sister lineage kept ever-growing rootless cheek teeth to grind fibrous foliage.',
        highlightQuestion:
          'What shared forelimb anatomy reveals that slow leaf-eating sloths and rapid-tongued anteaters are sister groups?',
      },
      {
        taxonId: 'folivora',
        title: 'The Golden Age of Diversity',
        narrative:
          'Today we picture sloths as sleepy tree-huggers, but for over 30 million years Folivora was one of the most ecologically diverse mammal radiations in the Americas. Dozens of sloth genera roamed Patagonian steppes, burrowed massive underground tunnels, scaled Andean peaks, and even colonized Caribbean islands.',
        highlightQuestion:
          'Why did ancient sloths evolve multi-chambered fermenting stomachs and unusually low metabolic rates?',
      },
      {
        taxonId: 'megatherium-americanum',
        title: 'Colossus of the Pampas',
        narrative:
          'Weighing up to 4 tonnes—as heavy as an adult bull elephant—Megatherium americanum was a titan of Pleistocene South America. Balancing on its hind feet and muscular tripod tail, it reared 6 meters into the air and used 40-centimeter curved claws to haul down entire tree branches.',
        highlightQuestion:
          'When Georges Cuvier described Megatherium in 1796, how did its anatomy prove that giant fossil mammals were related to living tree sloths?',
      },
      {
        taxonId: 'thalassocnus-natans',
        title: 'The Sloths That Returned to the Sea',
        narrative:
          'Along the hyper-arid desert coast of Miocene and Pliocene Peru, food on land was scarce, but the Humboldt Current teemed with marine kelp and seagrass. Thalassocnus natans evolved dense, heavy ribs and limb bones—natural diving weights—allowing it to walk along the Pacific seafloor and graze underwater like a marine iguana or dugong.',
        highlightQuestion:
          'How do paleontologists tell from bone density alone (osteosclerosis) that Thalassocnus grazed on the ocean floor?',
      },
      {
        taxonId: 'bradypus-variegatus',
        title: 'Convergent Masters of the Canopy',
        narrative:
          'When the Ice Age megafaunal extinctions wiped out all ground sloths, only tiny canopy-dwelling sloths survived, camouflaged by symbiotic green algae in their fur. Remarkably, DNA and protein studies proved that living three-toed sloths (Bradypus) and two-toed sloths (Choloepus) evolved their upside-down suspensory lifestyle completely independently!',
        highlightQuestion:
          'How did three-toed sloths break the nearly universal mammalian rule of having exactly seven neck vertebrae?',
      },
    ],
  },
  {
    id: 'deep-roots-to-humans',
    title: 'From Hydrothermal Vents to Humankind',
    subtitle:
      "Walk the grand 4-billion-year unbroken thread connecting Earth's earliest chemoautotrophic cell to modern human consciousness.",
    eraSpan: '4.2 BYA – Present (Eoarchean to Anthropocene)',
    domain: 'ANIMAL',
    heroTaxonId: 'homo-sapiens',
    stops: [
      {
        taxonId: 'luca',
        title: 'The Spark in the Deep Sea',
        narrative:
          "Four billion years ago, in warm alkaline hydrothermal vents on the primordial ocean floor, the Last Universal Common Ancestor (LUCA) harnessed natural proton gradients across mineral pores. Every living thing today—from sequoias to humans—still uses LUCA's exact genetic code, ribosomes, and rotary ATP synthase motors.",
        highlightQuestion:
          'What shared molecular machinery in every cell of your body proves all life on Earth traces back to a single ancestor?',
      },
      {
        taxonId: 'eukaryota',
        title: 'The Fateful Merger That Powered Complex Life',
        narrative:
          'For two billion years life remained microbial, until an Asgard archaeon engulfed an oxygen-breathing bacterium that became the mitochondrion. With thousands of energy-generating mitochondria per cell and a protective nucleus, Eukaryota unlocked the genomic energy budget required to build complex macroscopic bodies.',
        highlightQuestion:
          "Why do your mitochondria still carry their own circular bacterial DNA separate from your cell's nucleus?",
      },
      {
        taxonId: 'metazoa',
        title: 'Cells That Refused to Part',
        narrative:
          'Around 600–800 million years ago, single-celled choanoflagellate-like ancestors began sticking together with collagen proteins and cell-junction molecules. True animals (Metazoa) were born: multicellular organisms with specialized nerve and muscle cells capable of coordinated movement and sensation.',
        highlightQuestion:
          'Why is the triple-helix protein collagen considered the structural glue that made the animal kingdom possible?',
      },
      {
        taxonId: 'chordata',
        title: 'The Flexible Dorsal Rod',
        narrative:
          'Amidst the Cambrian Explosion (~535 MYA), worm-like swimming deuterostomes evolved a stiff yet flexible cartilage-like rod along their back—the notochord—paired with a hollow dorsal nerve cord. Instead of crunching inward when muscles contracted, the notochord flexed side-to-side, powering fast swimming.',
        highlightQuestion:
          'What remnant of the ancient chordate notochord still cushions the bones of your spine today?',
      },
      {
        taxonId: 'mammalia',
        title: 'Night Watchers Under Dinosaur Feet',
        narrative:
          'In the shadow of Triassic and Jurassic dinosaurs, small warm-blooded synapsids shrank into nocturnal insectivores. To thrive in the dark, early mammals evolved insulating fur, milk-producing mammary glands, and repurposed three spare lower-jaw bones into the tiny malleus, incus, and stapes of the middle ear.',
        highlightQuestion:
          'How did shrinking lower jaw bones give mammals the sharpest high-frequency hearing in the vertebrate world?',
      },
      {
        taxonId: 'primates',
        title: 'The Arboreal Leap Into 3D Vision',
        narrative:
          'After the asteroid cleared the skies 66 million years ago, early primates took to the flowering rainforest canopy. Leaping between thin branches favored forward-facing stereoscopic eyes for pinpoint depth perception, grasping hands with flat nails instead of claws, and an expanded visual brain.',
        highlightQuestion:
          'Did forward-facing binocular eyes evolve in primates to spot fruit, or to judge distances while leaping across branches?',
      },
      {
        taxonId: 'hominini',
        title: 'Standing Up on the African Savanna',
        narrative:
          'Between 6 and 7 million years ago in drying East African woodlands, our lineage diverged from chimpanzees and stood upright on two legs. Bipedalism came millions of years before giant brains, freeing hominin hands to carry food, comfort infants, and eventually knap stone tools.',
        highlightQuestion:
          'How does the position of the foramen magnum (where the spinal cord enters the skull) reveal whether a fossil hominin walked upright?',
      },
      {
        taxonId: 'homo-sapiens',
        title: 'The Symbolic Storyteller',
        narrative:
          'Emerging in Africa around 300,000 years ago, Homo sapiens combined a high globular braincase with grammatical language, symbolic art, and cumulative culture. For the first time in 4 billion years, a branch of the evolutionary tree became capable of reconstructing the tree itself.',
        highlightQuestion:
          'What happens when an evolutionary lineage begins passing down knowledge through culture faster than through DNA?',
      },
    ],
  },
  {
    id: 'greening-of-earth',
    title: 'Greening the Planet: Algae to Giant Sequoias',
    subtitle:
      'Discover how photosynthetic cells captured sunlight, conquered barren continental rock, built towering forests, and painted the world with flowers.',
    eraSpan: '1.6 BYA – Present (Mesoproterozoic to Holocene)',
    domain: 'PLANT',
    heroTaxonId: 'sequoiadendron-giganteum',
    stops: [
      {
        taxonId: 'archaeplastida',
        title: 'The Stolen Sun-Engine',
        narrative:
          'Over 1.6 billion years ago, a predatory eukaryote swallowed a photosynthetic cyanobacterium—and instead of digesting it, kept it alive as a solar-powered partner. That enslaved microbe became the chloroplast, founding Archaeplastida and giving rise to all red algae, green algae, and land plants.',
        highlightQuestion:
          'How many membranes surround a plant chloroplast, and why does that prove it was once a free-living bacterium?',
      },
      {
        taxonId: 'viridiplantae',
        title: 'Green Pigments & Cellulose Armor',
        narrative:
          'Within the plastid lineage, Green Plants (Viridiplantae) added chlorophyll-b to capture a wider spectrum of sunlight, stacked their photosynthetic membranes into grana, and armored their cells in tough cellulose walls. Freshwater charophyte green algae soon edged onto damp mudflats.',
        highlightQuestion:
          'Why does chlorophyll absorb red and blue wavelengths of sunlight while reflecting bright green back to our eyes?',
      },
      {
        taxonId: 'embryophyta',
        title: 'First Footsteps Onto Barren Continents',
        narrative:
          'Around 470 million years ago in the Ordovician, continents were sterile expanses of bare rock until early embryophytes crept ashore. To survive lethal UV rays and drying winds, they evolved a waxy waterproof cuticle, breathing pores (stomata), and protective maternal tissue around their embryos.',
        highlightQuestion:
          'How did early land plants weathering continental rocks trigger a global ice age at the end of the Ordovician?',
      },
      {
        taxonId: 'tracheophyta',
        title: 'Plumbing & Lignin: Reaching for the Sky',
        narrative:
          'Moss-like plants stayed hugging the damp ground until Tracheophyta invented internal vascular plumbing (xylem and phloem) reinforced with rigid lignin polymers. With tough waterproof tubes to pull water up against gravity, plants began the first vertical race for sunlight.',
        highlightQuestion:
          "Why couldn't fungi or bacteria easily digest wood for millions of years after plants first invented lignin?",
      },
      {
        taxonId: 'cooksonia',
        title: 'The Finger-Tall Pioneer',
        narrative:
          "Look closely at Silurian rock beds (~430 MYA) and you'll find Cooksonia: a leafless, rootless plant barely a few centimeters tall, consisting of simple Y-shaped green stems tipped with spore-bearing trumpets. Yet this humble pioneer laid the foundation for every forest on Earth.",
        highlightQuestion:
          'With no leaves at all, how did Cooksonia perform photosynthesis and release its spores?',
      },
      {
        taxonId: 'spermatophyta',
        title: 'The Seed: A Time Capsule for Life',
        narrative:
          'Early vascular plants like ferns still needed a film of rainwater for swimming sperm to reach an egg. Seed plants (Spermatophyta) broke that barrier by packaging male gametes into airborne pollen grains and encasing the fertilized embryo with a nutrient supply inside a tough seed coat.',
        highlightQuestion:
          'How is the evolution of the plant seed in the Devonian remarkably parallel to the amniotic egg in vertebrates?',
      },
      {
        taxonId: 'sequoiadendron-giganteum',
        title: 'Monarchs of the Gymnosperm Forests',
        narrative:
          'Naked-seed gymnosperms dominated the Mesozoic world and produced the largest living organisms by volume on Earth: Giant Sequoias. Protected by spongy, tannin-rich bark up to 90 centimeters thick, a single sequoia can pump 1,000 liters of water a day into the sky for over 3,000 years.',
        highlightQuestion:
          'Why do Giant Sequoias actually depend on periodic forest fires to open their cones and clear the soil for their tiny seeds?',
      },
      {
        taxonId: 'angiospermae',
        title: 'The Cretaceous Flower & Fruit Revolution',
        narrative:
          "Around 140 million years ago, angiosperms unveiled a radical evolutionary contract: brightly colored, nectar-rich flowers to recruit insects as targeted pollen couriers, and sweet fruits to entice animals into dispersing seeds. What Darwin called an 'abominable mystery' remade terrestrial ecosystems forever.",
        highlightQuestion:
          'How did the co-evolution of flowers and pollinating insects accelerate speciation in both kingdoms simultaneously?',
      },
    ],
  },
  {
    id: 'fungi-and-microbes',
    title: 'The Hidden Rulers: Microbes, Archaea & Fungi',
    subtitle:
      'Explore the unseen biochemical empires that oxygenated the sky, birthed complex cells, and wired the underground Wood Wide Web.',
    eraSpan: '4.0 BYA – Present (Archean to Holocene)',
    domain: 'FUNGI',
    heroTaxonId: 'amanita-muscaria',
    stops: [
      {
        taxonId: 'luca',
        title: 'The Primordial Metabolic Engine',
        narrative:
          'Long before plants or animals existed, life began as a purely microbial planetary network. At the root of the tree, LUCA established the universal triplet genetic code and protein synthesis machinery that still unites every bacterium, archaeon, mushroom, and human.',
        highlightQuestion:
          "Why do biologists say that visible plants and animals are just 'recent decorative twigs' on an overwhelmingly microbial Tree of Life?",
      },
      {
        taxonId: 'bacteria',
        title: 'The Master Chemists of Earth',
        narrative:
          'Splitting early from the trunk of life, Bacteria armored themselves in peptidoglycan cell walls and invented virtually every metabolic pathway known to science—from nitrogen fixation and sulfur respiration to fermentation and antibiotic warfare.',
        highlightQuestion:
          'How many bacterial cells live inside and on the human body compared to your own human cells?',
      },
      {
        taxonId: 'cyanobacteria',
        title: 'Architects of the Blue Sky',
        narrative:
          "Around 2.7 billion years ago, Cyanobacteria linked two photosystems together to split abundant water molecules using sunlight—releasing toxic free oxygen gas as waste. Over hundreds of millions of years, their stromatolite reefs rusted the oceans, created the ozone layer, and terraformed Earth's atmosphere.",
        highlightQuestion:
          "Why was the Great Oxidation Event triggered by cyanobacteria simultaneously the greatest pollution crisis and greatest opportunity in Earth's history?",
      },
      {
        taxonId: 'archaea',
        title: 'Extremophiles of the Third Domain',
        narrative:
          'Until Carl Woese sequenced ribosomal RNA in 1977, science mistook Archaea for ordinary bacteria. In reality, their ether-linked membrane lipids make them nearly indestructible in boiling acid springs and deep-sea vents, while their DNA-reading machinery looks astonishingly like our own.',
        highlightQuestion:
          'How do branched ether-linked lipids allow archaeal cell membranes to stay intact in boiling hydrothermal water?',
      },
      {
        taxonId: 'lokiarchaeota',
        title: "Loki's Castle & The Origin of Us",
        narrative:
          "Discovered in freezing seabed mud near an Arctic hydrothermal vent named Loki's Castle in 2015, Lokiarchaeota solved one of biology's greatest mysteries. These Asgard archaea carry 'eukaryotic signature proteins' for cytoskeleton remodeling—proving that the host cell that swallowed the mitochondrion was an archaeon.",
        highlightQuestion:
          'Why did the discovery of Lokiarchaeota change the textbook three-domain tree into a two-domain fusion where Eukaryotes branch from within Archaea?',
      },
      {
        taxonId: 'opisthokonta',
        title: 'The Surprising Kinship of Mushrooms & Humans',
        narrative:
          'Fast-forward to complex eukaryotes: where do Fungi belong? For centuries botanists grouped mushrooms with plants, but genetics revealed that Fungi and Animals share a single clade—Opisthokonta—characterized by cells propelled by a single rear flagellum and shared chitin/collagen pathways.',
        highlightQuestion:
          'Why is a chanterelle mushroom evolutionary closer to you than it is to the oak tree it grows under?',
      },
      {
        taxonId: 'fungi',
        title: 'The Underground Mycelial Network',
        narrative:
          'Instead of swallowing food like animals, Fungi turned their stomachs inside out: they weave microscopic chitin threads (hyphae) through soil and wood, secreting powerful enzymes to dissolve rock minerals and tough plant lignin. Without fungal decomposers, Earth would be buried under miles of unrotted wood.',
        highlightQuestion:
          'How did mycorrhizal fungi help the very first rootless land plants colonize barren rocks 470 million years ago?',
      },
      {
        taxonId: 'amanita-muscaria',
        title: 'The Symbiotic Forest Guardian',
        narrative:
          "With its scarlet cap and white warts, the Fly Agaric (Amanita muscaria) is the world's most recognizable toadstool—yet the mushroom is merely the brief fruiting body of a vast underground organism. Its mycelium wraps around birch and pine roots, trading mined soil phosphorus and nitrogen for the tree's sunlit sugars.",
        highlightQuestion:
          "Why do forest trees willingly give away up to 30% of their photosynthetic carbon to underground ectomycorrhizal fungi?",
      },
    ],
  },
];

export const EVOLUTIONARY_LEAPS: readonly EvolutionaryLeap[] = [
  {
    id: 'leap-luca',
    title: 'Universal Genetic Code & ATP Synthase',
    cladeId: 'luca',
    timeAgo: '~4.0 BYA',
    geologicalEra: 'Eoarchean',
    summary:
      'Establishment of DNA/RNA information storage, ribosomes for translating mRNA into proteins, and rotary ATP synthase driven by proton gradients.',
    impactOnLife:
      'Created the universal operating system inherited by every single organism that has ever lived on Earth.',
    domain: 'ROOT',
  },
  {
    id: 'leap-photosynthesis',
    title: 'Oxygenic Photosynthesis',
    cladeId: 'cyanobacteria',
    timeAgo: '~2.7 BYA',
    geologicalEra: 'Neoarchean',
    summary:
      'Coupling of Photosystems I and II to split water molecules with solar photons, liberating molecular oxygen (O2) into the oceans and atmosphere.',
    impactOnLife:
      'Triggered the Great Oxidation Event, formed the protective stratospheric ozone shield, and enabled high-energy aerobic respiration.',
    domain: 'BACTERIA',
  },
  {
    id: 'leap-eukaryogenesis',
    title: 'The Complex Nucleus & Mitochondria',
    cladeId: 'eukaryota',
    timeAgo: '~2.1 BYA',
    geologicalEra: 'Paleoproterozoic',
    summary:
      'Endosymbiotic merger of an Asgard archaeon host with an alphaproteobacterium (mitochondrion), accompanied by a membrane-bound nucleus and endomembrane system.',
    impactOnLife:
      'Expanded available energy per gene by orders of magnitude, making large, complex multicellular organisms possible.',
    domain: 'ROOT',
  },
  {
    id: 'leap-multicellularity',
    title: 'True Multicellularity & Collagen',
    cladeId: 'metazoa',
    timeAgo: '~800 MYA',
    geologicalEra: 'Tonian / Ediacaran',
    summary:
      'Evolution of extracellular collagen matrices, cadherin cell-adhesion proteins, embryonic blastula stages, and specialized nerve and muscle tissues.',
    impactOnLife:
      'Transformed microscopic filter-feeding colonies into macroscopic animals capable of coordinated movement and active sensing.',
    domain: 'ANIMAL',
  },
  {
    id: 'leap-bilateria',
    title: 'Bilateral Symmetry & Cephalization',
    cladeId: 'bilateria',
    timeAgo: '~570 MYA',
    geologicalEra: 'Ediacaran',
    summary:
      'Organization of the body into mirror-image left and right sides with a distinct front head (concentrating eyes and brain), rear tail, and through-gut.',
    impactOnLife:
      'Ignited the Cambrian evolutionary arms race by enabling directional hunting, burrowing, and rapid evasive locomotion.',
    domain: 'ANIMAL',
  },
  {
    id: 'leap-vertebrata',
    title: 'Mineralized Backbone & Cranium',
    cladeId: 'vertebrata',
    timeAgo: '~520 MYA',
    geologicalEra: 'Early Cambrian',
    summary:
      'Development of neural crest cells, a protective skull encasing a tripartite brain, and segmented vertebral elements reinforcing the notochord.',
    impactOnLife:
      'Allowed chordates to grow dramatically larger, swim with high-power muscular leverage, and protect complex sensory organs.',
    domain: 'ANIMAL',
  },
  {
    id: 'leap-jaws',
    title: 'Hinged Jaws & Paired Fins',
    cladeId: 'gnathostomata',
    timeAgo: '~440 MYA',
    geologicalEra: 'Silurian',
    summary:
      'Modification of anterior gill arches into opposable biting jaws armed with teeth, paired pelvic/pectoral fins, and an adaptive immune system.',
    impactOnLife:
      'Revolutionized vertebrate ecology from passive mud-sucking and filter-feeding to active apex predation.',
    domain: 'ANIMAL',
  },
  {
    id: 'leap-vascular-plants',
    title: 'Vascular Tissue & Lignin on Land',
    cladeId: 'tracheophyta',
    timeAgo: '~425 MYA',
    geologicalEra: 'Silurian',
    summary:
      'Invention of lignified xylem and phloem conduits along with true roots and stems to transport water and nutrients high above the soil.',
    impactOnLife:
      'Enabled plants to grow into towering forests, build deep continental soils, and draw down atmospheric CO2.',
    domain: 'PLANT',
  },
  {
    id: 'leap-tetrapoda',
    title: 'Four Limbs with Digits',
    cladeId: 'tetrapoda',
    timeAgo: '~375 MYA',
    geologicalEra: 'Late Devonian',
    summary:
      'Transformation of lobe-finned pectoral and pelvic fins into weight-bearing limbs with articulated wrists, ankles, fingers, and toes.',
    impactOnLife:
      'Opened the terrestrial continents to vertebrate colonization, giving rise to amphibians, reptiles, dinosaurs, birds, and mammals.',
    domain: 'ANIMAL',
  },
  {
    id: 'leap-amniota',
    title: 'The Self-Contained Amniotic Egg',
    cladeId: 'amniota',
    timeAgo: '~320 MYA',
    geologicalEra: 'Carboniferous',
    summary:
      'Evolution of extraembryonic membranes (amnion, chorion, allantois) and waterproof keratinized skin.',
    impactOnLife:
      'Freed vertebrate reproduction from ponds and streams, allowing reptiles and synapsids to conquer dry continental interiors.',
    domain: 'ANIMAL',
  },
  {
    id: 'leap-seeds',
    title: 'Seeds & Airborne Pollen',
    cladeId: 'spermatophyta',
    timeAgo: '~319 MYA',
    geologicalEra: 'Carboniferous',
    summary:
      'Encapsulation of the plant embryo and nutrient tissue inside a desiccation-resistant seed coat, paired with wind- or animal-borne pollen.',
    impactOnLife:
      'Freed plant fertilization from needing liquid water films, allowing forests to spread across dry mountains and inland plains.',
    domain: 'PLANT',
  },
  {
    id: 'leap-mammalia',
    title: 'Hair, Middle Ear Bones & Milk',
    cladeId: 'mammalia',
    timeAgo: '~210 MYA',
    geologicalEra: 'Late Triassic',
    summary:
      'Endothermic metabolism insulated by hair, lactation via mammary glands, and repurposing of former jaw bones into three middle-ear ossicles.',
    impactOnLife:
      'Enabled nocturnal mastery, intensive parental care, large neocortical brain expansion, and eventual global mammalian radiation.',
    domain: 'ANIMAL',
  },
  {
    id: 'leap-flight',
    title: 'Powered Avian Flight & Feathers',
    cladeId: 'aves',
    timeAgo: '~150 MYA',
    geologicalEra: 'Late Jurassic',
    summary:
      'Refinement of theropod feathers into asymmetrical aerodynamic airfoils, fused skeletal elements (pygostyle, furcula), and toothless beaks.',
    impactOnLife:
      'Carried the dinosaur lineage into the skies and enabled avian dinosaurs to survive the end-Cretaceous asteroid extinction.',
    domain: 'ANIMAL',
  },
  {
    id: 'leap-flowers',
    title: 'Flowers & Fruit Co-Evolution',
    cladeId: 'angiospermae',
    timeAgo: '~135 MYA',
    geologicalEra: 'Early Cretaceous',
    summary:
      'Evolution of reproductive flowers, double fertilization producing nutritive endosperm, and ovary walls ripening into seed-dispersing fruits.',
    impactOnLife:
      'Sparked an explosive co-evolutionary partnership with pollinating insects and frugivorous birds and mammals, reshaping land ecosystems.',
    domain: 'PLANT',
  },
];

export const WHOS_CLOSER_CHALLENGES: readonly WhosCloserChallenge[] = [
  {
    id: 'challenge-coelacanth',
    promptTitle: 'Which organism is evolutionarily closer to the deep-sea Coelacanth?',
    anchorTaxonId: 'actinistia',
    candidateAId: 'homo-sapiens',
    candidateBId: 'actinopterygii',
    closerCandidateId: 'homo-sapiens',
    mrcaWithCloserId: 'sarcopterygii',
    mrcaWithFartherId: 'osteichthyes',
    funFactExplanation:
      'Despite living in the deep ocean with scales and gills, the Coelacanth (Actinistia) is a lobe-finned fish (Sarcopterygii)! Its fleshy fins contain bone structures homologous to human arms and legs, making it closer to a Modern Human than to 99% of living ray-finned fish (salmon, tuna, goldfish).',
  },
  {
    id: 'challenge-mushroom',
    promptTitle: 'Is a Fly Agaric Mushroom closer to a Modern Human or a French Rose?',
    anchorTaxonId: 'amanita-muscaria',
    candidateAId: 'homo-sapiens',
    candidateBId: 'rosa-gallica',
    closerCandidateId: 'homo-sapiens',
    mrcaWithCloserId: 'opisthokonta',
    mrcaWithFartherId: 'eukaryota',
    funFactExplanation:
      "Mushrooms don't photosynthesize! Fungi and Animals both belong to the superclade Opisthokonta (sharing a ~1.3-billion-year-old ancestor with a single posterior flagellum and chitin/collagen pathways), whereas green plants branched off much earlier near the base of Eukaryota.",
  },
  {
    id: 'challenge-trex',
    promptTitle: "Who is Tyrannosaurus rex's closer relative: a living Ostrich or a Triceratops?",
    anchorTaxonId: 'tyrannosaurus-rex',
    candidateAId: 'struthio-camelus',
    candidateBId: 'triceratops-horridus',
    closerCandidateId: 'struthio-camelus',
    mrcaWithCloserId: 'theropoda',
    mrcaWithFartherId: 'dinosauria',
    funFactExplanation:
      "Even though T-Rex and Triceratops lived side-by-side in Late Cretaceous Montana 66 million years ago, Triceratops belongs to the 'bird-hipped' Ornithischia branch that split at the base of Dinosauria ~233 MYA. Both T-Rex and the Common Ostrich are bipedal hollow-boned Theropods!",
  },
  {
    id: 'challenge-sloths-anteater',
    promptTitle:
      "Is the Brown-throated Three-toed Sloth closer to Hoffmann's Two-toed Sloth or an Anteater?",
    anchorTaxonId: 'bradypus-variegatus',
    candidateAId: 'choloepus-hoffmanni',
    candidateBId: 'vermilingua',
    closerCandidateId: 'choloepus-hoffmanni',
    mrcaWithCloserId: 'folivora',
    mrcaWithFartherId: 'pilosa',
    funFactExplanation:
      'Although three-toed and two-toed sloths diverged ~30 million years ago and evolved their upside-down treetop lifestyle independently from different ground-sloth ancestors, both still belong to the sloth suborder Folivora, whereas anteaters (Vermilingua) are their sister suborder within Pilosa.',
  },
  {
    id: 'challenge-sloth-armadillo',
    promptTitle: 'Is a Three-toed Sloth closer to an Armored Armadillo or a Chimpanzee?',
    anchorTaxonId: 'bradypus-variegatus',
    candidateAId: 'cingulata',
    candidateBId: 'pan',
    closerCandidateId: 'cingulata',
    mrcaWithCloserId: 'xenarthra',
    mrcaWithFartherId: 'placentalia',
    funFactExplanation:
      'Tree sloths and chimpanzees both hang out in tropical forest canopies, but that\'s pure ecological convergence! Sloths and armadillos (Cingulata) both belong to the ancient South American superorder Xenarthra, united by unique extra interlocking joints in their lower backbones.',
  },
  {
    id: 'challenge-whale-wolf',
    promptTitle: 'Who is closer to the ocean-dwelling Blue Whale: a Gray Wolf or a Modern Human?',
    anchorTaxonId: 'balaenoptera-musculus',
    candidateAId: 'canis-lupus',
    candidateBId: 'homo-sapiens',
    closerCandidateId: 'canis-lupus',
    mrcaWithCloserId: 'laurasiatheria',
    mrcaWithFartherId: 'boreoeutheria',
    funFactExplanation:
      'Whales evolved from hoofed land mammals inside the northern superorder Laurasiatheria, which also includes wolves, cats, bats, and horses! Humans belong to the sister superorder Euarchontoglires (primates and rodents).',
  },
  {
    id: 'challenge-yeast-microbes',
    promptTitle:
      "Single-celled Baker's Yeast is microscopic—is it closer to a Human or to Lokiarchaeota?",
    anchorTaxonId: 'saccharomyces-cerevisiae',
    candidateAId: 'homo-sapiens',
    candidateBId: 'lokiarchaeota',
    closerCandidateId: 'homo-sapiens',
    mrcaWithCloserId: 'opisthokonta',
    mrcaWithFartherId: 'cellular-organisms',
    funFactExplanation:
      "Even though Baker's Yeast (Saccharomyces cerevisiae) and Lokiarchaeota are both single-celled microbes, yeast is a true eukaryotic fungus in Opisthokonta! That makes humble bread yeast a close cousin of humans, and why scientists use yeast to study human cell-cycle genes.",
  },
  {
    id: 'challenge-cyanobacteria',
    promptTitle: "Is 'Blue-Green Algae' (Cyanobacteria) closer to E. coli or to Green Plants?",
    anchorTaxonId: 'cyanobacteria',
    candidateAId: 'escherichia-coli',
    candidateBId: 'viridiplantae',
    closerCandidateId: 'escherichia-coli',
    mrcaWithCloserId: 'bacteria',
    mrcaWithFartherId: 'cellular-organisms',
    funFactExplanation:
      "Don't let the nickname 'blue-green algae' fool you! Cyanobacteria are true prokaryotic Bacteria closely related to E. coli. Green plants only acquired photosynthesis because their eukaryotic ancestor swallowed a cyanobacterium 1.6 billion years ago!",
  },
  {
    id: 'challenge-shark-megalodon',
    promptTitle:
      'Is the Great White Shark closer to the extinct giant Megalodon or the bony Coelacanth?',
    anchorTaxonId: 'carcharodon-carcharias',
    candidateAId: 'otodus-megalodon',
    candidateBId: 'actinistia',
    closerCandidateId: 'otodus-megalodon',
    mrcaWithCloserId: 'chondrichthyes',
    mrcaWithFartherId: 'gnathostomata',
    funFactExplanation:
      'Both the Great White Shark and Megalodon are cartilaginous mackerel sharks in the class Chondrichthyes! The Coelacanth is a lobe-finned bony fish whose lineage split from sharks way back at the dawn of jawed vertebrates (Gnathostomata) 440 million years ago.',
  },
  {
    id: 'challenge-honeybee-trilobite',
    promptTitle:
      'Is a Western Honeybee closer to an extinct Paleozoic Trilobite or an Octopus (Mollusca)?',
    anchorTaxonId: 'apis-mellifera',
    candidateAId: 'trilobita',
    candidateBId: 'mollusca',
    closerCandidateId: 'trilobita',
    mrcaWithCloserId: 'arthropoda',
    mrcaWithFartherId: 'protostomia',
    funFactExplanation:
      'Even though Trilobites lived on the ocean floor 500 million years ago and went extinct before dinosaurs existed, both honeybees and trilobites wear jointed chitinous exoskeletons and compound eyes as members of Arthropoda! Mollusks branched off much deeper in Protostomia.',
  },
  {
    id: 'challenge-sequoia-ginkgo',
    promptTitle:
      "Is California's Giant Sequoia closer to a Ginkgo tree or the pioneer vascular plant Cooksonia?",
    anchorTaxonId: 'sequoiadendron-giganteum',
    candidateAId: 'ginkgo-biloba',
    candidateBId: 'cooksonia',
    closerCandidateId: 'ginkgo-biloba',
    mrcaWithCloserId: 'gymnospermae',
    mrcaWithFartherId: 'tracheophyta',
    funFactExplanation:
      "Despite Ginkgo's fan-shaped deciduous leaves looking nothing like sequoia needles, both Giant Sequoias and Ginkgoes are 'naked-seed' plants in Gymnospermae! Cooksonia was an ancient spore-bearing vascular plant that lived millions of years before seeds evolved.",
  },
  {
    id: 'challenge-human-rodent-mammoth',
    promptTitle:
      'Who is evolutionarily closer to a Modern Human: a Rodent (Mouse/Capybara) or a Woolly Mammoth?',
    anchorTaxonId: 'homo-sapiens',
    candidateAId: 'rodentia',
    candidateBId: 'mammuthus-primigenius',
    closerCandidateId: 'rodentia',
    mrcaWithCloserId: 'euarchontoglires',
    mrcaWithFartherId: 'placentalia',
    funFactExplanation:
      'Primates (including humans) and Rodents belong to the same placental superorder, Euarchontoglires, sharing a common ancestor ~75 million years ago! Woolly Mammoths and elephants belong to Afrotheria, an ancient placental branch that diverged back when Africa was an isolated continent.',
  },
];

export function getJourneyById(id: string): EvolutionaryJourney | null {
  return EVOLUTIONARY_JOURNEYS.find((journey) => journey.id === id) ?? null;
}

export function getLeapForClade(cladeId: string): EvolutionaryLeap | null {
  return EVOLUTIONARY_LEAPS.find((leap) => leap.cladeId === cladeId) ?? null;
}
