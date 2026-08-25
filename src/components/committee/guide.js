/**
 * The guide, in English and Urdu.
 *
 * One person reads this, occasionally, when he has forgotten what a button
 * does. So: short sentences, the order the screens actually sit in the tab bar,
 * and no word this app does not itself use.
 *
 * Urdu is a full translation, not a summary -- a viewer who only reads Urdu
 * should be able to run the whole month from this screen alone. It is carried
 * over from the desktop app, with every sentence that described a laptop, a
 * printer or a USB stick rewritten rather than dropped: a translation that
 * still tells somebody to print a sheet on a phone is worse than no
 * translation, because it reads as though the app has a feature it has not.
 */
export const GUIDE = [
  {
    icon: "dashboard",
    en: {
      title: "What this app is for",
      body: [
        "Every month, ten people each put in Rs 4,000. The pot goes to one person, in turn. That person pays it back a little every month, on top of his own ordinary contribution, until his turn comes round again.",
        "This app keeps that record. It does not change what anyone actually owes — it only shows it and remembers it, so nothing has to be carried in a notebook alone.",
      ],
    },
    ur: {
      title: "یہ ایپ کس کام کے لیے ہے",
      body: [
        "ہر مہینے دس افراد میں سے ہر ایک 4,000 روپے جمع کرواتا ہے۔ یہ رقم باری باری ایک فرد کو دی جاتی ہے۔ وہ فرد اپنی معمول کی قسط کے ساتھ ساتھ یہ رقم تھوڑی تھوڑی کر کے واپس کرتا ہے، یہاں تک کہ اس کی باری دوبارہ آ جائے۔",
        "یہ ایپ صرف یہ ریکارڈ رکھتی ہے۔ یہ کسی کے اصل واجبات کو نہیں بدلتی — صرف دکھاتی اور یاد رکھتی ہے، تاکہ سب کچھ صرف ایک کاپی کے سہارے نہ رہے۔",
      ],
    },
  },
  {
    icon: "clock",
    en: {
      title: "The flow, every month",
      body: [
        "The same handful of steps, every month, mostly on the \"This month\" screen:",
        "1. Sign in as manager.",
        "2. Open \"This month\". As each person hands over his Rs 4,000, press \"Mark paid\" beside his name.",
        "3. As anyone still repaying an earlier withdrawal hands over his installment, press \"Repayment\" against his name and type what he gave you.",
        "4. When it is time to hand the committee over, use the withdrawal card, check who is next in the queue, and give it to him. The app refuses on its own if the account cannot afford it.",
        "5. Once everyone has paid, press \"Close month\" to move on. If something was missed, reopen it, fix it, and close it again.",
        "6. Press \"Share summary\" and send the month's sheet to the other nine — on WhatsApp, or however you already talk to them. That sheet is the only thing most of them will ever see.",
        "Nothing here has to happen in one sitting. A contribution or repayment can be recorded any day of the month, as it actually arrives.",
      ],
    },
    ur: {
      title: "ہر مہینے کا طریقہ کار",
      body: [
        "ہر مہینے یہی چند مراحل دہرائے جاتے ہیں، زیادہ تر \"اس مہینے\" کی سکرین پر:",
        "1۔ منیجر کے طور پر سائن ان کریں۔",
        "2۔ \"اس مہینے\" کھولیں۔ جیسے ہی کوئی فرد اپنے 4,000 روپے دے، اس کے نام کے سامنے \"ادا شدہ\" دبائیں۔",
        "3۔ جو رکن پہلے کی نکلوائی گئی رقم واپس کر رہا ہے، جیسے ہی وہ اپنی قسط دے، اس کے نام کے سامنے \"قسط\" دبائیں اور جو رقم اس نے دی وہ لکھیں۔",
        "4۔ جب کمیٹی دینے کا وقت آئے تو نکلوانے والا کارڈ استعمال کریں، دیکھیں کہ باری کس کی ہے، اور اسے رقم دے دیں۔ اگر کھاتہ یہ برداشت نہ کر سکے تو ایپ خود ہی منع کر دے گی۔",
        "5۔ جب سب نے ادائیگی کر دی ہو تو آگے بڑھنے کے لیے \"مہینہ بند کریں\" دبائیں۔ اگر کچھ رہ گیا ہو تو اسے دوبارہ کھولیں، درست کریں، اور دوبارہ بند کر دیں۔",
        "6۔ \"خلاصہ بھیجیں\" دبائیں اور مہینے کی شیٹ باقی نو ارکان کو بھیج دیں — واٹس ایپ پر، یا جیسے آپ پہلے سے ان سے بات کرتے ہیں۔ زیادہ تر ارکان صرف یہی شیٹ دیکھتے ہیں۔",
        "یہ سب کچھ ایک ہی وقت میں کرنا ضروری نہیں۔ چندہ یا قسط مہینے کے کسی بھی دن ریکارڈ کی جا سکتی ہے، جیسے ہی وہ اصل میں موصول ہو۔",
      ],
    },
  },
  {
    icon: "lock",
    en: {
      title: "Signing in",
      body: [
        "Muhammad Arshad signs in as manager. He can record contributions and payments, hand over the committee, and change its rules.",
        "A viewer login can look at everything and change nothing — useful for a member who wants to check the books himself.",
        "The app asks for the password every time it is opened. That is deliberate: it means handing somebody the phone to look at a figure does not hand him the ability to record a payment in your name.",
      ],
    },
    ur: {
      title: "لاگ ان کرنا",
      body: [
        "محمد ارشد \"منیجر\" کے طور پر سائن ان کرتے ہیں۔ وہ چندہ اور ادائیگیاں درج کر سکتے ہیں، کمیٹی کسی کو دے سکتے ہیں، اور اصول تبدیل کر سکتے ہیں۔",
        "\"ویور\" لاگ ان سے سب کچھ دیکھا جا سکتا ہے مگر کچھ بھی تبدیل نہیں کیا جا سکتا — یہ اس رکن کے لیے مفید ہے جو خود کھاتہ دیکھنا چاہے۔",
        "ایپ ہر بار کھلنے پر پاس ورڈ مانگتی ہے۔ یہ جان بوجھ کر ہے: اس کا مطلب ہے کہ کسی کو فون دے کر کوئی رقم دکھانا اسے آپ کے نام پر اندراج کرنے کا اختیار نہیں دیتا۔",
      ],
    },
  },
  {
    icon: "dashboard",
    en: {
      title: "Dashboard — the first screen",
      body: [
        "Shows how much money is in the account, how many people have paid this month, how much is still owed back across every withdrawal, and how much is safe to hand over each month.",
        "If a warning appears here, it means the agreed amount is more than the account can safely carry right now. It explains why, and what would fix it — hand over less, collect repayments faster, or have everyone put in a little more.",
      ],
    },
    ur: {
      title: "ڈیش بورڈ — پہلی سکرین",
      body: [
        "یہ دکھاتی ہے کہ کمیٹی کے کھاتے میں کتنی رقم ہے، اس مہینے کتنے لوگوں نے ادائیگی کی ہے، تمام نکلوائی گئی رقوم میں سے کتنی واپس آنی ابھی باقی ہے، اور ہر مہینے کتنی رقم دینا محفوظ ہے۔",
        "اگر یہاں کوئی انتباہ نظر آئے تو اس کا مطلب ہے کہ طے شدہ رقم اس سے زیادہ ہے جو کھاتہ ابھی محفوظ طریقے سے برداشت کر سکتا ہے۔ یہ بتاتی ہے کہ ایسا کیوں ہے، اور اسے کیسے ٹھیک کیا جا سکتا ہے — کم رقم دے کر، تیزی سے قسطیں وصول کر کے، یا ہر فرد سے تھوڑی زیادہ رقم لے کر۔",
      ],
    },
  },
  {
    icon: "month",
    en: {
      title: "This month — the screen you use most",
      body: [
        "Ordered the way the month actually happens: contributions first, then repayments, then the withdrawal.",
        "Mark paid: press the button next to a name as their Rs 4,000 comes in.",
        "Repayment: for a member still paying back an earlier withdrawal, press \"Repayment\" and type the amount he handed you. Nothing stops him paying more than the installment — that only ends his withdrawal sooner.",
        "Give the committee: pick who is due next and hand over the amount. The app refuses if the account cannot afford it, and says why — either the money is not there, or handing it over would leave the account too thin later on.",
        "Close month: once everyone has paid, press this to move on to the next month. If it was closed by mistake, it can be reopened from \"Past months\".",
        "Share summary: makes the sheet the other nine members actually see, as a PDF you can send them.",
      ],
    },
    ur: {
      title: "اس مہینے — سب سے زیادہ استعمال ہونے والی سکرین",
      body: [
        "اسی ترتیب میں جس طرح مہینہ اصل میں چلتا ہے: پہلے چندہ، پھر قسطیں، پھر کمیٹی کی ادائیگی۔",
        "ادا شدہ: جیسے ہی کسی کے 4,000 روپے آئیں، اس کے نام کے سامنے بٹن دبائیں۔",
        "قسط: جو رکن پہلے سے لی گئی رقم واپس کر رہا ہے، اس کے لیے \"قسط\" دبائیں اور وہ رقم لکھیں جو اس نے آپ کو دی۔ وہ اپنی قسط سے زیادہ بھی دے سکتا ہے — اس سے صرف اس کی واپسی جلدی مکمل ہو جاتی ہے۔",
        "کمیٹی دیں: اگلی باری والے شخص کو منتخب کریں اور رقم دے دیں۔ اگر کھاتہ یہ برداشت نہیں کر سکتا تو ایپ منع کر دے گی اور وجہ بتائے گی — یا تو رقم موجود نہیں، یا یہ رقم دینے سے کھاتہ آگے چل کر بہت کم رہ جائے گا۔",
        "مہینہ بند کریں: جب سب نے ادائیگی کر دی ہو تو یہ دبائیں تاکہ اگلے مہینے پر جایا جا سکے۔ غلطی سے بند ہو جانے کی صورت میں اسے \"گزشتہ مہینے\" سے دوبارہ کھولا جا سکتا ہے۔",
        "خلاصہ بھیجیں: وہی شیٹ پی ڈی ایف کی صورت میں بنتی ہے جو باقی نو ارکان دیکھتے ہیں، اور آپ اسے انہیں بھیج سکتے ہیں۔",
      ],
    },
  },
  {
    icon: "members",
    en: {
      title: "Members",
      body: [
        "Every person's own history: what he has put in, what he has taken out, what he still owes, and when his turn came round.",
        "His stake is what he has put in less what he still owes. It can be below zero for somebody part-way through repaying — that is normal, and it climbs back as he repays. Every member's stake added together is exactly the money in the account.",
        "\"Share statement\" sends that person his own sheet.",
      ],
    },
    ur: {
      title: "ارکان",
      body: [
        "ہر فرد کی مکمل تاریخ: اس نے کتنا جمع کروایا، کتنا نکالا، اس پر کتنا باقی ہے، اور اس کی باری کب آئی۔",
        "اس کا حصہ وہ رقم ہے جو اس نے جمع کروائی، منہا وہ جو اس پر باقی ہے۔ جو رکن ابھی رقم واپس کر رہا ہو اس کا حصہ صفر سے کم بھی ہو سکتا ہے — یہ معمول کی بات ہے، اور واپسی کے ساتھ بڑھتا جاتا ہے۔ تمام ارکان کے حصے جوڑ کر بالکل وہی رقم بنتی ہے جو کھاتے میں موجود ہے۔",
        "\"سٹیٹمنٹ بھیجیں\" سے اس فرد کو اس کی اپنی شیٹ بھیجی جا سکتی ہے۔",
      ],
    },
  },
  {
    icon: "history",
    en: {
      title: "Past months",
      body: [
        "Every earlier month, exactly as it stood when it was closed. Nothing here can be changed — a correction is made by reversing the original entry, wherever it was recorded. Reach it from the dashboard or from Settings.",
      ],
    },
    ur: {
      title: "گزشتہ مہینے",
      body: [
        "ہر پچھلا مہینہ، بالکل ویسا جیسے وہ بند کیا گیا تھا۔ یہاں کچھ بھی تبدیل نہیں کیا جا سکتا — کوئی اصلاح اصل اندراج کو ریورس کر کے کی جاتی ہے، چاہے وہ کہیں بھی درج ہوا ہو۔ اس تک ڈیش بورڈ یا سیٹنگز سے پہنچا جا سکتا ہے۔",
      ],
    },
  },
  {
    icon: "projection",
    en: {
      title: "Projection",
      body: [
        "Shows what the account will look like over the next few years if things carry on as they are, and whether the agreed monthly amount is actually one the account can sustain, or only sustain later.",
        "Change any of the figures at the top to test a different payout, repayment period, or contribution before agreeing to it with the members. It is the same arithmetic the app uses to refuse a withdrawal, so anything that looks safe here will be allowed.",
      ],
    },
    ur: {
      title: "تخمینہ (پراجیکشن)",
      body: [
        "دکھاتی ہے کہ اگر معاملات اسی طرح چلتے رہیں تو آئندہ چند سالوں میں کھاتہ کیسا نظر آئے گا، اور کیا طے شدہ ماہانہ رقم ابھی برقرار رکھی جا سکتی ہے یا صرف بعد میں۔",
        "اوپر دی گئی رقوم تبدیل کر کے آپ ارکان سے طے کرنے سے پہلے کوئی مختلف رقم، واپسی کی مدت، یا چندہ آزما کر دیکھ سکتے ہیں۔ یہ وہی حساب ہے جس کی بنیاد پر ایپ کسی رقم سے انکار کرتی ہے، اس لیے جو یہاں محفوظ نظر آئے وہ اجازت پا جائے گا۔",
      ],
    },
  },
  {
    icon: "save",
    en: {
      title: "Backing up — read this one",
      body: [
        "The committee's records are kept on this phone and nowhere else. If the app is uninstalled, or the phone is lost or broken, they are gone. Android will not warn you about this.",
        "In Settings, press \"Back up now\" and send the file somewhere that is not this phone — WhatsApp it to yourself, email it, put it on a memory card. Do it after closing each month; that is about a minute a month.",
        "It is one file and it holds everything, including the logins. To put it back, press \"Restore\" and choose the file. Afterwards the passwords are the ones from the backup, not whatever was set up on this phone.",
      ],
    },
    ur: {
      title: "بیک اپ — یہ ضرور پڑھیں",
      body: [
        "کمیٹی کا ریکارڈ صرف اسی فون پر محفوظ ہے، کہیں اور نہیں۔ اگر ایپ ان انسٹال ہو جائے، یا فون گم یا خراب ہو جائے، تو یہ ختم ہو جائے گا۔ اینڈرائیڈ آپ کو اس بارے میں خبردار نہیں کرے گا۔",
        "سیٹنگز میں \"ابھی بیک اپ لیں\" دبائیں اور فائل کہیں ایسی جگہ بھیج دیں جو یہ فون نہ ہو — خود کو واٹس ایپ کریں، ای میل کریں، یا میموری کارڈ پر رکھ لیں۔ ہر مہینہ بند کرنے کے بعد ایسا کریں؛ یہ مہینے میں تقریباً ایک منٹ کا کام ہے۔",
        "یہ ایک ہی فائل ہے اور اس میں سب کچھ ہوتا ہے، لاگ ان بھی۔ واپس لانے کے لیے \"بحال کریں\" دبائیں اور فائل منتخب کریں۔ اس کے بعد پاس ورڈ وہی ہوں گے جو بیک اپ میں تھے، نہ کہ وہ جو اس فون پر بنائے گئے تھے۔",
      ],
    },
  },
  {
    icon: "settings",
    en: {
      title: "Settings",
      body: [
        "Change the committee's own rules — the monthly contribution, how long a withdrawal takes to repay, the agreed payout. This only affects what happens from here on; nothing already recorded is rewritten, and nobody halfway through repaying has his monthly figure changed.",
        "Add or remove logins, change a password, or reset one for someone else.",
      ],
    },
    ur: {
      title: "سیٹنگز",
      body: [
        "کمیٹی کے اپنے اصول تبدیل کریں — ماہانہ چندہ، رقم واپس کرنے کی مدت، اور طے شدہ رقم۔ یہ صرف آئندہ پر اثر انداز ہوتا ہے؛ جو کچھ پہلے سے درج ہو چکا وہ تبدیل نہیں ہوتا، اور جو رکن ابھی رقم واپس کر رہا ہو اس کی ماہانہ قسط بھی نہیں بدلتی۔",
        "لاگ ان شامل یا ختم کریں، پاس ورڈ تبدیل کریں، یا کسی اور کا پاس ورڈ دوبارہ سیٹ کریں۔",
      ],
    },
  },
  {
    icon: "undo",
    en: {
      title: "If something is entered wrong",
      body: [
        "Nothing in this app can be edited or deleted — that is deliberate. A mistake is corrected by reversing the entry: press \"Reverse\" next to it. Both the original and the reversal stay on the record and cancel out in every total, so nothing is hidden, only corrected in the open.",
      ],
    },
    ur: {
      title: "اگر کوئی اندراج غلط ہو جائے",
      body: [
        "اس ایپ میں کچھ بھی مٹایا یا تبدیل نہیں کیا جا سکتا — یہ جان بوجھ کر ایسا رکھا گیا ہے۔ کوئی غلطی اندراج کو \"ریورس\" کر کے درست کی جاتی ہے۔ اصل اور ریورس دونوں اندراج ریکارڈ میں رہتے ہیں اور ہر کل رقم میں ایک دوسرے کو کاٹ دیتے ہیں، تاکہ کچھ بھی چھپایا نہ جائے، صرف کھلے عام درست کیا جائے۔",
      ],
    },
  },
];
