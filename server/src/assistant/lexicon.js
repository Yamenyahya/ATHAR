/*
 * Vocabulary of the ATHAR assistant. Every canonical value maps to the words people actually type, in English
 * and in common (Egyptian) Arabic. Text is normalised before matching (see nlu.js), so Arabic entries are
 * written without diacritics, with ا for أ/إ/آ, ه for ة and ي for ى.
 */
export const CITY_WORDS = {
  Cairo: ['cairo', 'kairo', 'nasr city', 'heliopolis', 'maadi', 'zamalek', 'new cairo', 'downtown', 'ain shams', 'القاهره', 'قاهره', 'مصر الجديده', 'مدينه نصر', 'المعادي'],
  Giza: ['giza', 'gizeh', 'dokki', 'mohandessin', 'mohandiseen', 'haram', 'sheikh zayed', 'october', '6th of october', '6 october', 'الجيزه', 'جيزه', 'الدقي', 'المهندسين', 'اكتوبر', 'الشيخ زايد'],
  Alexandria: ['alexandria', 'alex', 'alexandrie', 'sidi gaber', 'smouha', 'montaza', 'الاسكندريه', 'اسكندريه', 'اسكندرية', 'الاسكندرية'],
  Mansoura: ['mansoura', 'mansourah', 'el mansoura', 'المنصوره', 'منصوره'],
};

export const CAUSE_WORDS = {
  Food: ['food', 'meal', 'meals', 'hunger', 'hungry', 'feeding', 'kitchen', 'cooking', 'iftar', 'ramadan bags', 'food bank', 'packing', 'pack boxes', 'اكل', 'طعام', 'وجبات', 'وجبه', 'افطار', 'شنط رمضان', 'تغذيه'],
  Education: ['education', 'educational', 'school', 'schools', 'tutoring', 'tutor kids', 'literacy', 'reading', 'homework', 'students', 'learning', 'تعليم', 'مدرسه', 'مدارس', 'دروس', 'محو اميه', 'طلاب'],
  Health: ['health', 'healthcare', 'medical camp', 'clinic', 'hospital', 'blood donation', 'eye screening', 'screening', 'صحه', 'صحي', 'مستشفي', 'عياده', 'قافله طبيه', 'تبرع بالدم'],
  Environment: ['environment', 'environmental', 'trees', 'tree planting', 'planting', 'cleanup', 'clean up', 'clean-up', 'beach', 'recycling', 'recycle', 'green', 'nile', 'plastic', 'climate', 'بيئه', 'شجر', 'زراعه', 'تنظيف', 'تدوير', 'الشاطئ'],
  Community: ['community', 'elderly', 'orphans', 'orphanage', 'clothes', 'donations', 'charity', 'poor families', 'refugees', 'neighbourhood', 'neighborhood', 'مجتمع', 'مسنين', 'ايتام', 'دار ايتام', 'ملابس', 'تبرعات', 'خيري', 'اسر'],
};

/* Professions count as skills too: "I'm a nurse" means Medical. */
export const SKILL_WORDS = {
  Teaching: ['teaching', 'teach', 'teacher', 'tutor', 'tutoring', 'instructor', 'mentor', 'تدريس', 'مدرس', 'مدرسه', 'معلم', 'اشرح'],
  Medical: ['medical', 'medicine', 'doctor', 'nurse', 'nursing', 'pharmacist', 'pharmacy', 'first aid', 'paramedic', 'dentist', 'طب', 'طبي', 'دكتور', 'طبيب', 'ممرض', 'ممرضه', 'صيدلي', 'اسعافات'],
  'Graphic design': ['graphic design', 'graphic designer', 'design', 'designer', 'designing', 'poster', 'posters', 'canva', 'photoshop', 'illustrator', 'social media design', 'تصميم', 'مصمم', 'جرافيك', 'بوستر'],
  Accounting: ['accounting', 'accountant', 'bookkeeping', 'finance', 'budget', 'excel', 'spreadsheets', 'محاسبه', 'محاسب', 'ميزانيه'],
  Photography: ['photography', 'photographer', 'photos', 'photo', 'camera', 'filming', 'video', 'تصوير', 'مصور', 'كاميرا'],
};

/* 0 = Sunday, matching the database and the matching engine. Egypt's weekend is Friday and Saturday. */
export const DAY_WORDS = {
  0: ['sunday', 'sundays', 'sun', 'الاحد', 'احد', 'يوم الحد', 'الحد'],
  1: ['monday', 'mondays', 'mon', 'الاثنين', 'الاتنين', 'اتنين', 'اثنين'],
  2: ['tuesday', 'tuesdays', 'tue', 'tues', 'الثلاثاء', 'التلات', 'تلات', 'الثلاث'],
  3: ['wednesday', 'wednesdays', 'wed', 'الاربعاء', 'الاربع', 'اربع'],
  4: ['thursday', 'thursdays', 'thu', 'thurs', 'الخميس', 'خميس'],
  5: ['friday', 'fridays', 'fri', 'الجمعه', 'جمعه'],
  6: ['saturday', 'saturdays', 'sat', 'السبت', 'سبت'],
};
export const WEEKEND_WORDS = ['weekend', 'weekends', 'week end', 'الويك اند', 'ويك اند', 'الاجازه', 'اجازه', 'الويكند'];
export const WEEKDAY_WORDS = ['weekday', 'weekdays', 'working days', 'work days', 'ايام الشغل', 'وسط الاسبوع'];

export const TIME_WINDOWS = {
  morning: { hours: [6, 12], words: ['morning', 'mornings', 'early', 'الصبح', 'صباحا', 'الصباح', 'بدري'] },
  midday: { hours: [11, 15], words: ['noon', 'midday', 'lunchtime', 'الظهر'] },
  afternoon: { hours: [12, 18], words: ['afternoon', 'afternoons', 'after lunch', 'العصر', 'بعد الظهر'] },
  evening: { hours: [17, 23], words: ['evening', 'evenings', 'night', 'nights', 'tonight', 'after work', 'after class', 'بالليل', 'مساء', 'المسا', 'باليل', 'بليل'] },
};

export const MODE_WORDS = {
  Online: ['online', 'remote', 'remotely', 'virtual', 'from home', 'at home', 'zoom', 'اونلاين', 'من البيت', 'اون لاين'],
  'On-site': ['in person', 'in-person', 'on site', 'on-site', 'onsite', 'offline', 'face to face', 'في المكان', 'حضوري'],
};

export const URGENT_WORDS = ['urgent', 'urgently', 'asap', 'right away', 'need help now', 'need people now', 'emergency', 'عاجل', 'ضروري', 'مستعجل'];

export const TRANSPORT_WORDS = {
  own: ['own transport', 'own car', 'my car', 'i drive', 'drive', 'driving', 'by car', 'car', 'walk', 'walking', 'i have transport', 'عربيتي', 'بعربيتي', 'عربيه', 'مواصلاتي'],
  'ride-share': ['ride-share', 'ride share', 'rideshare', 'carpool', 'car pool', 'a ride', 'need a ride', 'lift', 'pick me up', 'uber', 'careem', 'حد يوصلني', 'توصيله'],
  public: ['public transport', 'public transportation', 'public', 'metro', 'bus', 'microbus', 'train', 'tram', 'مترو', 'اتوبيس', 'ميكروباص', 'مواصلات'],
};

export const YES_WORDS = ['yes', 'yeah', 'yep', 'yup', 'sure', 'ok', 'okay', 'confirm', 'confirmed', 'do it', 'go ahead', 'please do', 'yes please', 'sounds good', 'of course', 'absolutely', 'correct', 'right', 'نعم', 'ايوه', 'ايوا', 'اه', 'تمام', 'اكيد', 'ماشي', 'موافق'];
export const NO_WORDS = ['no', 'nope', 'nah', 'not now', 'dont', "don't", 'do not', 'never mind', 'nevermind', 'stop', 'not really', 'لا', 'لاء', 'مش دلوقتي', 'بلاش', 'لا شكرا'];

/* Ordinals refer to the last list the assistant showed. */
export const ORDINAL_WORDS = {
  1: ['first', '1st', 'number 1', 'number one', '#1', 'option 1', 'الاول', 'اول واحد', 'الاولي'],
  2: ['second', '2nd', 'number 2', 'number two', '#2', 'option 2', 'التاني', 'الثاني', 'تاني واحد', 'التانيه'],
  3: ['third', '3rd', 'number 3', 'number three', '#3', 'option 3', 'التالت', 'الثالث', 'التالته'],
  last: ['last', 'last one', 'the last', 'الاخير', 'اخر واحد'],
  this: ['that one', 'this one', 'it', 'that', 'this', 'the one', 'ده', 'دي', 'دا'],
};

/*
 * Intents and the phrases that signal them, with weights. Multi-word phrases are stronger evidence than single
 * words. The agent combines these scores with the entities found and with the conversation state.
 */
export const INTENT_PHRASES = {
  greet: [['hi', 1], ['hello', 1], ['hey', 1], ['hiya', 1], ['salam', 1], ['salaam', 1], ['السلام عليكم', 2], ['اهلا', 1], ['مرحبا', 1], ['هاي', 1]],
  thanks: [['thanks', 2], ['thank you', 2], ['thx', 2], ['appreciate it', 2], ['شكرا', 2], ['متشكر', 2], ['ميرسي', 2]],
  help: [['help', 1], ['what can you do', 3], ['how can you help', 3], ['what do you do', 3], ['how do i use', 2], ['commands', 2], ['options', 1], ['مساعده', 1], ['تقدر تعمل ايه', 3], ['بتعمل ايه', 3]],
  about: [['what is athar', 3], ['about athar', 3], ['who are you', 3], ['are you a bot', 3], ['are you human', 3], ['are you real', 2], ['انت مين', 3], ['يعني ايه اثر', 3]],
  smartfill: [['smart fill', 3], ['smartfill', 3], ['how does matching work', 3], ['how do you choose', 3], ['how do you pick', 3], ['why recommended', 3], ['why do you recommend', 3], ['overbook', 2], ['overbooking', 2], ['match score', 2], ['how does it work', 2]],
  find: [['find', 2], ['search', 2], ['show me', 2], ['show', 1], ['looking for', 2], ['look for', 2], ['recommend', 2], ['suggest', 2], ['suggestion', 2], ['suggestions', 2], ['opportunities', 2], ['opportunity', 2], ['activities', 1], ['activity', 1], ['volunteer', 1], ['volunteering', 2], ['want to help', 2], ['want to volunteer', 3], ['something to do', 2], ['any', 1], ['anything', 1], ['available', 1], ["i'm free", 2], ['i am free', 2], ['free on', 2], ['what about', 2], ['how about', 2], ['instead', 1], ['more', 1], ['other', 1], ['else', 1], ['nearby', 2], ['near me', 2], ['اتطوع', 2], ['تطوع', 2], ['دور', 1], ['ابحث', 2], ['عايز', 1], ['عاوز', 1], ['نشاط', 1], ['انشطه', 2], ['فرص', 2], ['فاضي', 2]],
  join: [['join', 3], ['sign me up', 4], ['sign up for', 3], ['sign up', 2], ['register me', 4], ['register for', 3], ['book', 2], ['book me', 4], ['enroll', 3], ['count me in', 4], ["i'll take", 3], ['i will take', 3], ['take the', 2], ['reserve', 3], ['i want that', 3], ['i want this', 3], ['i want the', 2], ["let's do", 2], ['اشترك', 3], ['سجلني', 4], ['احجز', 3], ['احجزلي', 4], ['عايز ده', 3]],
  my_signups: [['my activities', 4], ['my sign-ups', 4], ['my signups', 4], ['my sign ups', 4], ['my registrations', 4], ['my bookings', 4], ['what am i signed up', 4], ['what did i join', 4], ['what have i joined', 4], ['my schedule', 4], ['my plans', 3], ['am i registered', 4], ['am i signed up', 4], ['am i confirmed', 4], ['انشطتي', 4], ['حجوزاتي', 4], ['اشتراكاتي', 4]],
  cancel: [['cancel', 3], ['withdraw', 3], ['drop out', 3], ["can't make it", 4], ['cannot make it', 4], ["can't go", 4], ['cannot go', 4], ['remove me', 4], ['unregister', 4], ['take me off', 4], ['الغي', 3], ['الغاء', 3], ['مش هقدر', 4]],
  save_prefs: [['remember', 3], ['save my', 3], ['save these', 3], ['save this', 3], ['save preferences', 4], ['save that', 3], ['update my profile', 4], ['add to my profile', 4], ['set my', 2], ['my skills are', 3], ['my skill is', 3], ['i live in', 3], ["i'm from", 2], ['i am from', 2], ['i am a', 2], ["i'm a", 2], ['i work as', 3], ['i usually have time', 3], ["i'm usually free", 3], ['i am usually free', 3], ['every', 1], ['احفظ', 3], ['افتكر', 3], ['انا ساكن', 3], ['انا من', 2]],
  why_status: [['why was i waitlisted', 5], ['why am i waitlisted', 5], ['why am i on the waitlist', 5], ['why was i confirmed', 5], ['why my status', 5], ['why this status', 5], ['why waitlist', 4], ['why the waitlist', 4], ['waitlisted', 2], ['waitlist', 1], ['ليه انا في الانتظار', 5]],
  ngo_status: [['forecast', 3], ['enough volunteers', 4], ['enough people', 4], ['will people come', 4], ['will enough', 3], ['turnout', 3], ['shortfall', 3], ['how is my activity', 4], ['how are my activities', 4], ['how is my event', 4], ['my events', 3], ['how is it looking', 3], ['how are we doing', 3], ['how many signed up', 3], ['who signed up', 3]],
  ngo_needs: [['need people', 3], ['need more people', 4], ['need more volunteers', 4], ['need volunteers', 3], ['understaffed', 4], ['short of people', 4], ['short of volunteers', 4], ['at risk', 3], ['not enough', 3]],
  post_help: [['post an activity', 4], ['post a new activity', 4], ['create an activity', 4], ['new activity', 3], ['add an activity', 4], ['post activity', 4], ['create event', 3], ['post an event', 4]],
  admin_pending: [['verify', 2], ['verification', 2], ['pending organisations', 4], ['pending organizations', 4], ['unverified', 3], ['waiting for verification', 4], ['organisations to check', 4], ['organizations to check', 4]],
  reset: [['start over', 4], ['reset', 3], ['clear', 2], ['new search', 3], ['forget that', 3], ['forget it', 2], ['from scratch', 3], ['ابدا من الاول', 4], ['امسح', 3]],
};
