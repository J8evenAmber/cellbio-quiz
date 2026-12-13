// Explanations for diagram labels: window.QUIZ_DIAGRAM_EXPLAIN[diagramId][label].
window.QUIZ_DIAGRAM_EXPLAIN = {
  'd-cell': {
    'mitochondrion': 'Double-membrane organelle that produces most of the cell\'s ATP; the power plant of non-photosynthetic cells.',
    'lysosome': 'Small acidic organelle full of digestive enzymes that breaks down worn-out components and engulfed material.',
    'peroxisome': 'Small organelle that carries out oxidative reactions, such as breaking down fatty acids and detoxifying hydrogen peroxide.',
    'nuclear envelope': 'Double membrane that encloses the nucleus and separates the DNA from the cytoplasm; it is continuous with the ER.',
    'Golgi apparatus': 'Stack of flattened cisternae that receives proteins from the ER and sorts them to the cell surface or endosomes.',
    'vesicle': 'Small membrane-bounded sac that shuttles cargo between compartments. It is a transport structure rather than an organelle.',
    'endoplasmic reticulum': 'Extensive membrane network continuous with the nuclear envelope, where membrane and secreted proteins are made and folded.'
  },
  'd-mito': {
    'inner mitochondrial membrane': 'Folded inner membrane that holds the electron transport chain and ATP synthase and maintains the proton gradient.',
    'outer mitochondrial membrane': 'Outer boundary of the mitochondrion, permeable to small molecules and enclosing the intermembrane space; it is not where the proton gradient is used to make ATP.',
    'ATP synthase': 'Enzyme complex in the inner membrane that uses the energy of the proton gradient to make ATP.',
    'NADH': 'Electron carrier made by glycolysis and the citric acid cycle. It donates electrons whose energy is converted into a proton gradient.',
    'citric acid cycle': 'Pathway in the mitochondrial matrix that oxidizes acetyl CoA and produces the NADH and FADH2 that feed the electron transport chain.',
    'acetyl CoA': 'Two-carbon molecule derived from food breakdown (such as glycolysis) that enters the citric acid cycle.'
  },
  'd-chloro': {
    'chloroplasts': 'Organelles of plant cells that carry out photosynthesis, using light energy to make ATP and NADPH.',
    'thylakoid membrane': 'Membrane of the thylakoid sacs, where the light-dependent reactions of photosynthesis take place.',
    'thylakoids': 'Flattened membrane sacs inside the chloroplast that contain the photosynthetic machinery.',
    'grana': 'Stacks of thylakoids, seen as piles of discs in electron micrographs.',
    'stroma': 'Fluid-filled space inside the chloroplast surrounding the thylakoids, where sugars are synthesized.',
    'vacuole': 'Large fluid-filled organelle of plant cells that stores substances and helps maintain turgor pressure.',
    'cell wall': 'Rigid layer outside the plasma membrane of plant cells that gives shape and mechanical support.'
  },
  'd-transport': {
    'solute': 'Molecule or nutrient carried by a transporter, which binds it at the solute-binding site; unlike an ion, it does not flow freely through a pore.',
    'ion': 'Small charged particle that passes through a channel pore, flowing down its electrochemical gradient rather than being bound by a transporter.',
    'cell membrane': 'Lipid bilayer that separates inside from outside and is crossed by transporters and channels.',
    'solute-binding site': 'Central site in a transporter that binds the solute and changes accessibility from one side of the membrane to the other.',
    'TRANSPORTER': 'Membrane protein with a central binding site that switches between sides of the membrane; used for molecules and nutrients.',
    'CHANNEL': 'Selective pore through the membrane that lets ions pass, with flow driven by the electrochemical gradient.'
  },
  'd-filaments': {
    'actin filament (AF)': 'Twisted two-strand filament, 8-9 nm thick, also called a microfilament. Myosin motors walk along it.',
    'intermediate filament (IF)': 'Rope-like filament of about 10 nm diameter that gives cells mechanical strength.',
    'microtubule (MT)': 'Hollow tube, the thickest filament at about 24 nm diameter; it is organized from centrosomes.'
  },
  'd-myosin': {
    'Head domain': 'Motor domain at the front of myosin. It is the ATPase that binds actin and walks along it, one step per ATPase cycle.',
    'Neck domain': 'Linker between head and tail that acts as the lever arm; its length sets the step size (long in myosin V, 36 nm).',
    'Tail domain': 'End of the molecule opposite the head. It carries the cargo, for example binding a vesicle.',
    'ATPase, binds to actin': 'Function of the head domain: hydrolyzes ATP to generate force and attaches to actin to walk along the filament.',
    'binds to substrate (e.g. vesicle)': 'Function of the tail domain: attaches to the cargo, such as a vesicle, that myosin transports.'
  },
  'd-dna': {
    'adenine': 'Purine base that pairs with thymine through two hydrogen bonds.',
    'thymine': 'Pyrimidine base found in DNA (replaced by uracil in RNA) that pairs with adenine.',
    'sugar-phosphate backbone': 'Outer strand of alternating sugar and phosphate groups that gives each DNA strand its 5\' to 3\' orientation. The bases point inward.',
    'guanine': 'Purine base that pairs with cytosine through three hydrogen bonds.',
    'cytosine': 'Pyrimidine base that pairs with guanine.',
    'phosphodiester bond': 'Covalent bond that links neighbouring nucleotides within one strand, joining the sugar of one to the phosphate of the next. It is not a hydrogen bond between strands.'
  },
  'd-helix': {
    'major groove': 'Wider groove of the double helix, where proteins such as transcription factors can read the bases.',
    'minor groove': 'Narrower groove of the double helix, where the two strands run closer together.'
  },
  'd-mrna': {
    'Cap': 'Modified nucleotide added to the 5\' end of the pre-mRNA, which protects it and marks it for processing and export.',
    'Transcription, 5\' capping': 'First step: RNA polymerase II starts transcribing and the 5\' end is capped while the RNA is still being made.',
    'Cleavage at Poly(A) site': 'Step in which the pre-mRNA is cut at the poly(A) signal near its 3\' end, before the tail is added.',
    'Poly(A) polymerase (PAP)': 'Enzyme that adds about 100-250 adenines to the cut 3\' end of the mRNA.',
    'Polyadenylation': 'Addition of the poly(A) tail of 100-250 adenines to the 3\' end. Without proper modification, the pre-mRNA is unstable and quickly degraded.',
    'RNA splicing': 'Removal of introns and joining of exons. Together with capping and the poly(A) tail, it gives a mature mRNA that is ready for nuclear export.'
  },
  'd-ribosome': {
    'growing polypeptide chain': 'Protein under construction, still linked to the tRNA in the P site and extended one amino acid at a time.',
    'newly bound charged tRNA': 'Aminoacyl-tRNA carrying the next amino acid, which has just arrived at the A site by matching its anticodon to the codon.',
    'E site': 'Exit site, where the empty tRNA leaves the ribosome after giving up its amino acid.',
    'P site': 'Site holding the tRNA that is linked to the growing polypeptide chain.',
    'A site': 'First binding site, the entry point for the incoming aminoacyl-tRNA (A for aminoacyl).'
  },
  'd-golgi': {
    'Nucleus': 'Organelle holding the DNA. Its outer membrane is continuous with the ER, the starting point of the secretory pathway.',
    'Endoplasmic Reticulum': 'Membrane network where proteins are made. It sends vesicles to the cis side of the Golgi.',
    'cis Golgi network': 'Sorting station at the entry face that receives vesicles from the ER; proteins that belong in the ER are sent back from here.',
    'cis cisterna': 'First stack in the Golgi, on the side facing the ER, where cargo from the ER is processed first.',
    'medial cisterna': 'Middle stack of the Golgi, between the cis and trans cisternae, where cargo is processed further.',
    'trans cisterna': 'Last stack of the Golgi, on the side facing the cell surface, where processing is completed.',
    'trans Golgi network': 'Sorting station at the exit face. It forms transport vesicles that go to endosomes or the cell surface.'
  },
  'd-mphase': {
    'interphase': 'Period between divisions in which the cell grows and replicates its DNA (2n to 4n). It is not part of M phase.',
    'prophase': 'First stage of M phase: chromosomes condense and the mitotic spindle starts to form, while the nuclear envelope is still intact.',
    'prometaphase': 'Nuclear envelope breaks down and spindle microtubules attach to the chromosomes, which have not yet lined up.',
    'metaphase': 'Chromosomes are lined up at the middle of the spindle, the metaphase plate, before the sister chromatids separate.',
    'anaphase': 'Sister chromatids separate and are pulled to opposite poles of the cell.',
    'telophase': 'Separated chromosomes reach the poles and decondense, and nuclear envelopes re-form around the two sets.',
    'cytokinesis': 'Division of the cytoplasm that pinches the cell into two daughter cells, usually overlapping with telophase.'
  },
  'd-gpcr': {
    'inactive receptor protein': 'GPCR at rest, with no signal molecule bound, so it does not act on the G protein.',
    'signal molecule': 'Extracellular ligand that binds the receptor and switches it on.',
    'inactive G protein': 'Trimer of alpha, beta and gamma subunits with GDP bound to alpha, waiting at the membrane.',
    'activated receptor': 'Ligand-bound GPCR that acts as a GEF on the G protein, triggering GDP-GTP exchange.',
    'GDP dissociation': 'Step in which the activated receptor makes Galpha release GDP and take up GTP, so the alpha subunit separates from beta-gamma.',
    'activated α subunit': 'Galpha with GTP bound, acting like a small GTPase; once dissociated from beta-gamma, it passes the signal on.',
    'activated βγ subunit': 'Beta-gamma dimer that has dissociated from Galpha-GTP and can signal to its own targets.'
  }
};
