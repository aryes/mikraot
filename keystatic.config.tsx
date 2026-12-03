/**
 * Keystatic: the browser editor for the site's content (src/content/pages/*.mdoc,
 * src/data/site.json and the menu, src/data/menu.json). Its components mirror the Markdoc tags in markdoc.config.mjs, so pages
 * open and save without losing anything. Locally it edits the files directly (npm run cms).
 */
import { collection, config, fields, singleton, type ComponentSchema } from '@keystatic/core';
import { block, inline, mark, wrapper } from '@keystatic/core/content-components';
import {
  Eye,
  EyeOff,
  Highlighter,
  Image,
  Keyboard,
  ListTree,
  Minus,
  Music,
  Newspaper,
  SquareCheck,
  Video,
  Volume2,
} from 'lucide-react';
import { slugFromTitle } from './src/lib/slug';

const collapseSchema = {
  expandText: fields.text({ label: 'טקסט לפתיחה (ריק = "פתרון")' }),
  collapseText: fields.text({ label: 'טקסט לסגירה (ריק = "הסתר")' }),
};

const content = fields.markdoc({
  label: 'תוכן',
  extension: 'mdoc',
  options: {
    heading: {
      levels: [2, 3, 4, 5, 6],
      schema: {
        anchor: fields.text({ label: 'עוגן (לקישורים בתוך העמוד)' }),
        // Markdoc attribute size="small" (markdoc.config.mjs); empty means the level's own size.
        // A dropdown is easier than typing "small"; it does write size="" into headings on a
        // page's first save, which is harmless (markdoc.config.mjs accepts it).
        size: fields.select({
          label: 'גודל',
          options: [
            { label: 'לפי הרמה', value: '' },
            { label: 'קטן', value: 'small' },
          ],
          defaultValue: '',
        }),
      },
    },
    table: true,
    image: false,
    code: false,
    codeBlock: false,
  },
  components: {
    highlight: mark({
      label: 'אות נלמדת (כתום)',
      icon: <Highlighter />,
      schema: {},
      style: { color: '#c2410c', fontWeight: 'bold' },
    }),
    muted: mark({
      label: 'הקשר (אפור)',
      icon: <EyeOff />,
      schema: {},
      style: { color: '#475569' },
    }),
    silent: mark({
      label: 'אות שאינה נשמעת (אפור בהיר)',
      icon: <EyeOff />,
      schema: {},
      style: { color: '#707070', textDecoration: 'underline dotted' },
    }),
    paseq: mark({
      label: 'פסק (קו חלול, לא לגרמיה)',
      icon: <Minus />,
      schema: {},
      style: {
        display: 'inline-block',
        margin: '0 0.06em',
        transform: 'scaleX(2)',
        WebkitTextFillColor: 'transparent',
        WebkitTextStroke: '0.03em currentColor',
      },
    }),
    kbd: mark({ label: 'הזחה (kbd)', icon: <Keyboard />, schema: {}, tag: 'kbd' }),
    collapse: mark({
      label: 'ביאור מוסתר',
      icon: <Eye />,
      schema: collapseSchema,
      style: { borderBottom: '1px dashed #8CB65F' },
    }),
    'collapse-block': wrapper({
      label: 'פתרון מוסתר (פסקאות)',
      icon: <Eye />,
      schema: collapseSchema,
    }),
    audio: inline({
      label: 'הקלטה',
      icon: <Volume2 />,
      schema: { src: fields.text({ label: 'קובץ (למשל /wp-content/uploads/…mp3)' }) },
    }),
    youtube: block({
      label: 'סרטון YouTube',
      icon: <Video />,
      schema: { videoId: fields.text({ label: 'מזהה הסרטון (11 תווים)' }) },
    }),
    screenshot: block({
      label: 'תמונה (בהיר וכהה)',
      icon: <Image />,
      schema: {
        light: fields.text({
          label: 'קובץ לתצוגה בהירה (בתיקייה src/assets/posts/)',
          validation: { length: { min: 1 } },
        }),
        dark: fields.text({ label: 'קובץ לתצוגה כהה (רשות)' }),
        alt: fields.text({
          label: 'תיאור התמונה (לקוראי מסך)',
          validation: { length: { min: 1 } },
        }),
      },
    }),
    'trope-quiz': block({
      label: 'חידון זיהוי טעמים',
      icon: <SquareCheck />,
      schema: {},
    }),
    'niqqud-quiz': block({
      label: 'חידון זיהוי ניקוד',
      icon: <SquareCheck />,
      schema: {},
    }),
    'vowel-classes': block({
      label: 'חידון סוג התנועה',
      icon: <SquareCheck />,
      schema: {},
    }),
    'qamats-quiz': block({
      label: 'חידון קמץ גדול או קטן',
      icon: <SquareCheck />,
      schema: {},
    }),
    'servant-quiz': block({
      label: 'חידון משרתים',
      icon: <SquareCheck />,
      schema: {},
    }),
    'dagesh-quiz': block({
      label: 'חידון דגש חזק או קל',
      icon: <SquareCheck />,
      schema: {},
    }),
    'shva-why': block({
      label: 'חידון למה השווא נע',
      icon: <SquareCheck />,
      schema: {},
    }),
    'qamats-why': block({
      label: 'חידון למה הקמץ קטן',
      icon: <SquareCheck />,
      schema: {},
    }),
    'shva-quiz': block({
      label: 'חידון שווא נע או נח',
      icon: <SquareCheck />,
      schema: {},
    }),
    'sign-quiz': block({
      label: 'חידון סימני הטעמים',
      icon: <SquareCheck />,
      schema: {},
    }),
    'quiz-summary': block({
      label: 'כל החידונים והתוצאות',
      icon: <SquareCheck />,
      schema: {},
    }),
    'section-pages': block({
      label: 'דפי הנושא (מהתפריט)',
      icon: <ListTree />,
      schema: {},
    }),
    picker: wrapper({
      label: 'בורר (רשימה מקוננת)',
      icon: <ListTree />,
      schema: {
        levels: fields.text({ label: 'שמות הרמות, מופרדים בפסיק (למשל חלק,ספר,פרשה,קריאה)' }),
        chapters: fields.text({
          label: 'שם שורת הקישורים כשהיא מגיעה לפני הרמה האחרונה (למשל פרק: בכתובים, ספר ← פרק)',
        }),
      },
    }),
    trope: inline({
      label: 'שם טעם (לפי הנוסח)',
      icon: <Music />,
      schema: {
        name: fields.text({ label: 'הטעם (כמו בכתובת העמוד שלו, למשל זקף-קטן)' }),
        nusach: fields.select({
          label: 'נוסח',
          options: [
            { label: 'לפי בחירת הקורא', value: '' },
            { label: 'אשכנזי', value: 'ashkenazi' },
            { label: 'ספרדי', value: 'sephardi' },
            { label: 'תימני', value: 'yemenite' },
          ],
          defaultValue: '',
        }),
        link: fields.checkbox({ label: 'קישור לעמוד הטעם', defaultValue: false }),
      },
    }),
    'latest-posts': block({ label: 'פוסטים אחרונים', icon: <Newspaper />, schema: {} }),
  },
});

/**
 * The main menu's entries (src/data/menu.json, read by src/lib/menu.ts, flattenMenu): a title and
 * an address, or a title and the entries under it (`children`); three levels, as the header shows.
 */
function menuEntries(label: string, children?: ComponentSchema) {
  return fields.array(
    fields.object({
      title: fields.text({ label: 'כותרת', validation: { length: { min: 1 } } }),
      url: fields.text({
        label: 'כתובת',
        description: 'למשל /מבטא/; ריק לכותרת שרק פותחת תפריט משנה',
      }),
      trope: fields.text({
        label: 'טעמים בכותרת',
        description: 'מזהי טעמים (מ-tropes.json), כדי שהכותרת תתחלף לפי הנוסח; בדרך כלל ריק',
      }),
      sephardiUrl: fields.text({
        label: 'כתובת בנוסח ספרדי',
        description:
          'אם בנוסח ספרדי הכניסה מובילה לעמוד אחר (רק בתת-תפריט הראשון, כמו שיר הטעמים); בדרך כלל ריק',
      }),
      description: fields.text({
        label: 'תיאור',
        description: 'שורה קצרה מתחת לכותרת בעמוד המדור, לכותרת בלי כתובת (לעמוד: תיאור ה-SEO שלו)',
      }),
      ...(children ? { children } : {}),
    }),
    { label, itemLabel: (props) => props.fields.title.value },
  );
}

export default config({
  storage: { kind: 'local' },
  // Hebrew interface; it also lays the editor out right-to-left.
  locale: 'he-IL',
  ui: { brand: { name: 'מקראות' } },
  collections: {
    pages: collection({
      label: 'עמודים ופוסטים',
      slugField: 'title',
      path: 'src/content/pages/*',
      format: { contentField: 'content' },
      entryLayout: 'content',
      columns: ['title'],
      schema: {
        // The address is proposed from the title (src/lib/slug.ts; Keystatic's own drops Hebrew).
        title: fields.slug({
          name: { label: 'כותרת' },
          slug: { label: 'כתובת (slug)', generate: slugFromTitle },
        }),
        trope: fields.text({
          label:
            'טעמים (כשהכותרת היא שמות טעמים: הכותרת לפי הנוסח; מזהים מ-src/data/tropes.json, מופרדים ברווח)',
        }),
        kind: fields.select({
          label: 'סוג',
          options: [
            { label: 'עמוד', value: 'page' },
            { label: 'פוסט', value: 'post' },
          ],
          defaultValue: 'page',
        }),
        parent: fields.relationship({ label: 'עמוד אב', collection: 'pages' }),
        order: fields.integer({ label: 'סדר', defaultValue: 0 }),
        date: fields.date({ label: 'תאריך', defaultValue: { kind: 'today' } }),
        categories: fields.array(fields.text({ label: 'קטגוריה (slug, מהגדרות האתר)' }), {
          label: 'קטגוריות (לפוסטים)',
          itemLabel: (props) => props.value,
        }),
        excerpt: fields.text({ label: 'תקציר', multiline: true }),
        draft: fields.checkbox({ label: 'טיוטה (לא מתפרסם)', defaultValue: false }),
        showLastUpdated: fields.checkbox({
          label: 'להציג ״עודכן לאחרונה״ (התאריך מתעדכן מעצמו כשהעמוד משתנה)',
          defaultValue: false,
        }),
        quizzes: fields.multiRelationship({
          label: 'חידונים לתרגול (תיבה בסוף העמוד; רק עמודי חידון)',
          collection: 'pages',
        }),
        comments: fields.checkbox({ label: 'תגובות בתחתית העמוד', defaultValue: true }),
        updates: fields.array(
          fields.object({
            date: fields.date({ label: 'תאריך', defaultValue: { kind: 'today' } }),
            note: fields.text({ label: 'מה חדש (שורה אחת, נשלח למנויים)' }),
          }),
          {
            label: 'הודעות על תוכן חדש בעמוד ("מה חדש" והניוזלטר)',
            itemLabel: (props) => `${props.fields.date.value ?? ''} – ${props.fields.note.value}`,
          },
        ),
        seo: fields.object(
          {
            title: fields.text({ label: 'כותרת לחיפוש (title)' }),
            description: fields.text({ label: 'תיאור לחיפוש', multiline: true }),
            ogImage: fields.text({ label: 'תמונה לשיתוף (נתיב)' }),
          },
          { label: 'SEO' },
        ),
        wpId: fields.integer({ label: 'מזהה וורדפרס (אל תשנו)' }),
        content,
      },
    }),
  },
  singletons: {
    menu: singleton({
      label: 'תפריט ראשי',
      path: 'src/data/menu',
      format: { data: 'json' },
      schema: {
        items: menuEntries('פריטים', menuEntries('תת-תפריט', menuEntries('תת-תפריט'))),
      },
    }),
    site: singleton({
      label: 'הגדרות האתר',
      path: 'src/data/site',
      format: { data: 'json' },
      schema: {
        title: fields.text({ label: 'שם האתר' }),
        tagline: fields.text({ label: 'תיאור קצר' }),
        copyright: fields.text({
          label: 'זכויות יוצרים',
          description: 'השם בשורה התחתונה, אחרי © והשנים',
        }),
        frontPage: fields.relationship({ label: 'עמוד הבית', collection: 'pages' }),
        author: fields.object(
          {
            name: fields.text({ label: 'שם' }),
            slug: fields.text({ label: 'כתובת (slug)' }),
          },
          { label: 'כותב הפוסטים' },
        ),
        categories: fields.array(
          fields.object({
            slug: fields.text({ label: 'כתובת (slug)' }),
            name: fields.text({ label: 'שם' }),
          }),
          { label: 'קטגוריות', itemLabel: (props) => props.fields.name.value },
        ),
      },
    }),
  },
});
