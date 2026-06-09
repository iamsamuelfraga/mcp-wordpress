// src/analyzers/stopwords.ts
// Top ~80 most common function words for each language.

export type Language = 'es' | 'en' | 'pt';

const ES = new Set([
  'a','al','algo','algunas','algunos','ante','antes','como','con','contra','cual','cuando',
  'de','del','desde','donde','durante','e','el','ella','ellas','ellos','en','entre','era',
  'erais','eran','eras','eres','es','esa','esas','ese','eso','esos','esta','estaba','estado',
  'estados','estamos','estan','estar','estas','este','esto','estos','estoy','fue','fuera',
  'ha','haber','habia','habian','han','has','hasta','hay','la','las','le','les','lo','los',
  'mas','me','mi','mis','mucho','muy','nada','ni','no','nos','nosotros','o','otra','otras',
  'otro','otros','para','pero','poco','por','porque','que','quien','se','sea','sin','sobre',
  'soy','su','sus','tambien','te','tiene','tienen','todo','todos','tu','tus','un','una',
  'unas','uno','unos','y','ya','yo',
]);

const EN = new Set([
  'a','about','above','after','again','against','all','am','an','and','any','are','as','at',
  'be','because','been','before','being','below','between','both','but','by','can','did','do',
  'does','doing','down','during','each','few','for','from','further','had','has','have','having',
  'he','her','here','hers','herself','him','himself','his','how','i','if','in','into','is','it',
  'its','itself','just','me','more','most','my','myself','no','nor','not','now','of','off','on',
  'once','only','or','other','our','ours','ourselves','out','over','own','same','she','should',
  'so','some','such','than','that','the','their','theirs','them','themselves','then','there',
  'these','they','this','those','through','to','too','under','until','up','very','was','we',
  'were','what','when','where','which','while','who','whom','why','will','with','you','your',
  'yours','yourself','yourselves',
]);

const PT = new Set([
  'a','ao','aos','aquela','aquelas','aquele','aqueles','aquilo','as','até','com','como','da',
  'das','de','dela','delas','dele','deles','depois','do','dos','e','é','ela','elas','ele',
  'eles','em','entre','era','eram','éramos','essa','essas','esse','esses','esta','estas',
  'este','estes','eu','foi','fomos','for','foram','fôramos','formos','fôssemos','há','isso',
  'isto','já','lhe','lhes','mais','mas','me','mesmo','meu','meus','minha','minhas','muito',
  'na','não','nas','nem','no','nos','nós','nossa','nossas','nosso','nossos','num','numa','o',
  'os','ou','para','pela','pelas','pelo','pelos','por','porque','qual','quando','que','quem',
  'são','se','seja','sem','será','seu','seus','só','sua','suas','também','te','tem','tém',
  'temos','tenho','teu','teus','tu','tua','tuas','um','uma','você','vocês',
]);

export const STOPWORDS: Record<Language, Set<string>> = { es: ES, en: EN, pt: PT };

export function isStopword(word: string, language: Language): boolean {
  return STOPWORDS[language].has(word.toLowerCase());
}
