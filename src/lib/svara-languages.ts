/** Languages Svara can speak. `label` is what caregivers see (and what the Care Plan stores); `name` is given to the voice agent. */
export const SVARA_LANGUAGES = [
  { label: 'English', name: 'English' }, { label: 'हिन्दी', name: 'Hindi' }, { label: 'ಕನ್ನಡ', name: 'Kannada' }, { label: 'தமிழ்', name: 'Tamil' },
  { label: 'తెలుగు', name: 'Telugu' }, { label: 'मराठी', name: 'Marathi' }, { label: 'বাংলা', name: 'Bengali' }, { label: 'ગુજરાતી', name: 'Gujarati' },
  { label: 'മലയാളം', name: 'Malayalam' }, { label: 'ਪੰਜਾਬੀ', name: 'Punjabi' }, { label: 'ଓଡ଼ିଆ', name: 'Odia' },
] as const;
export const SVARA_LANGUAGE_LABELS = SVARA_LANGUAGES.map((l) => l.label) as [string, ...string[]];
/** English name of a stored language label; unknown values are ignored so the agent is never given a made-up language. */
export const languageName = (label: unknown) => SVARA_LANGUAGES.find((l) => l.label === label || l.name === label)?.name ?? '';

export const SVARA_OPENING_ENGLISH = 'Namaste, this is Svara calling from Nayuva, the newborn care companion. This is a short call to see how the little one is doing at home, with a few quick questions along the way. Is now a good time?';
/** The same opening greeting in each language, so the very first sentence of a call is already in the caregiver's
 * chosen language. Only the language changes, never what is said. Wording needs a native-speaker check. */
const OPENINGS: Record<string, string> = {
  English: SVARA_OPENING_ENGLISH,
  Hindi: 'नमस्ते, मैं स्वरा बोल रही हूँ, नयुवा से, जो नवजात शिशु की देखभाल में आपका साथी है। यह एक छोटी सी कॉल है, यह जानने के लिए कि घर पर आपका नन्हा शिशु कैसा है, और साथ में कुछ छोटे सवाल भी होंगे। क्या अभी बात करने का सही समय है?',
  Kannada: 'ನಮಸ್ತೆ, ನಾನು ಸ್ವರಾ, ನವಜಾತ ಶಿಶು ಆರೈಕೆಯ ಸಂಗಾತಿ ನಯುವಾದಿಂದ ಕರೆ ಮಾಡುತ್ತಿದ್ದೇನೆ. ಮನೆಯಲ್ಲಿ ನಿಮ್ಮ ಪುಟ್ಟ ಮಗು ಹೇಗಿದೆ ಎಂದು ತಿಳಿಯಲು ಇದು ಒಂದು ಚಿಕ್ಕ ಕರೆ, ಜೊತೆಗೆ ಕೆಲವು ಸಣ್ಣ ಪ್ರಶ್ನೆಗಳಿವೆ. ಈಗ ಮಾತನಾಡಲು ಸರಿಯಾದ ಸಮಯವೇ?',
  Tamil: 'வணக்கம், நான் ஸ்வரா, பிறந்த குழந்தை பராமரிப்புத் துணையான நயுவாவிலிருந்து அழைக்கிறேன். வீட்டில் உங்கள் குழந்தை எப்படி இருக்கிறது என்று தெரிந்துகொள்ள இது ஒரு சிறிய அழைப்பு, சில சிறிய கேள்விகளும் இருக்கும். இப்போது பேச நல்ல நேரமா?',
  Telugu: 'నమస్తే, నేను స్వరా, నవజాత శిశు సంరక్షణ సహచరి నయువా నుండి కాల్ చేస్తున్నాను. ఇంట్లో మీ చిన్నారి ఎలా ఉందో తెలుసుకోవడానికి ఇది ఒక చిన్న కాల్, కొన్ని చిన్న ప్రశ్నలు కూడా ఉంటాయి. ఇప్పుడు మాట్లాడటానికి సరైన సమయమేనా?',
  Marathi: 'नमस्ते, मी स्वरा बोलत आहे, नवजात बाळाच्या काळजीतील सोबती नयुवाकडून. घरी तुमचे बाळ कसे आहे हे जाणून घेण्यासाठी हा एक छोटासा कॉल आहे, सोबत काही छोटे प्रश्न असतील. आत्ता बोलण्यासाठी योग्य वेळ आहे का?',
  Bengali: 'নমস্কার, আমি স্বরা, নবজাতকের যত্নের সঙ্গী নয়ুভা থেকে বলছি। বাড়িতে আপনার ছোট্ট শিশুটি কেমন আছে তা জানতে এটি একটি ছোট কল, সঙ্গে কয়েকটি ছোট প্রশ্ন থাকবে। এখন কি কথা বলার ভালো সময়?',
  Gujarati: 'નમસ્તે, હું સ્વરા બોલું છું, નવજાત શિશુની સંભાળના સાથી નયુવા તરફથી. ઘરે તમારું નાનું બાળક કેમ છે તે જાણવા માટે આ એક નાનો કૉલ છે, સાથે થોડા નાના પ્રશ્નો પણ હશે. શું અત્યારે વાત કરવાનો યોગ્ય સમય છે?',
  Malayalam: 'നമസ്കാരം, ഞാൻ സ്വര, നവജാത ശിശു പരിചരണത്തിലെ കൂട്ടാളിയായ നയുവയിൽ നിന്നാണ് വിളിക്കുന്നത്. വീട്ടിൽ നിങ്ങളുടെ കുഞ്ഞ് എങ്ങനെയിരിക്കുന്നു എന്നറിയാനുള്ള ഒരു ചെറിയ കോളാണിത്, കൂടെ കുറച്ച് ചെറിയ ചോദ്യങ്ങളും ഉണ്ടാകും. ഇപ്പോൾ സംസാരിക്കാൻ പറ്റിയ സമയമാണോ?',
  Punjabi: 'ਨਮਸਤੇ, ਮੈਂ ਸਵਰਾ ਬੋਲ ਰਹੀ ਹਾਂ, ਨਵਜੰਮੇ ਬੱਚੇ ਦੀ ਦੇਖਭਾਲ ਦੇ ਸਾਥੀ ਨਯੁਵਾ ਵੱਲੋਂ। ਘਰ ਵਿੱਚ ਤੁਹਾਡਾ ਨਿੱਕਾ ਬੱਚਾ ਕਿਵੇਂ ਹੈ, ਇਹ ਜਾਣਨ ਲਈ ਇਹ ਇੱਕ ਛੋਟੀ ਜਿਹੀ ਕਾਲ ਹੈ, ਨਾਲ ਕੁਝ ਛੋਟੇ ਸਵਾਲ ਵੀ ਹੋਣਗੇ। ਕੀ ਹੁਣ ਗੱਲ ਕਰਨ ਦਾ ਸਹੀ ਸਮਾਂ ਹੈ?',
  Odia: 'ନମସ୍କାର, ମୁଁ ସ୍ୱରା, ନବଜାତ ଶିଶୁ ଯତ୍ନର ସାଥୀ ନୟୁଭାରୁ କଲ୍ କରୁଛି। ଘରେ ଆପଣଙ୍କ ଛୋଟ ଶିଶୁ କେମିତି ଅଛି ଜାଣିବା ପାଇଁ ଏହା ଏକ ଛୋଟ କଲ୍, ସାଥିରେ କିଛି ଛୋଟ ପ୍ରଶ୍ନ ରହିବ। ଏବେ କଥା ହେବା ପାଇଁ ଠିକ୍ ସମୟ କି?',
};
/** Opening greeting for a language name or label; English when the language is unknown. */
export const svaraOpening = (language: unknown) => OPENINGS[languageName(language)] ?? SVARA_OPENING_ENGLISH;
