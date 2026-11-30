// @ts-check
/**
 * How page content (src/content/pages/*.mdoc) renders. The tags are the ones the WordPress import
 * produces (scripts/content/wp-to-markdoc.ts) and the Keystatic editor offers (keystatic.config.tsx).
 */
import { Markdoc, component, defineMarkdocConfig, nodes } from '@astrojs/markdoc/config';
import { headingId, headingLink } from './src/lib/markdoc-headings.mjs';
import { td, thead } from './src/lib/markdoc-tables.mjs';

/** A tag rendered as a plain element with a fixed class. */
const styled = (/** @type {string} */ element, /** @type {string} */ className) => ({
  render: element,
  attributes: { class: { type: String, default: className } },
});

const collapse = (/** @type {boolean} */ inline) => ({
  render: component('./src/components/content/Collapse.astro'),
  attributes: {
    expandText: { type: String },
    collapseText: { type: String },
    inline: { type: Boolean, default: inline },
  },
});

export default defineMarkdocConfig({
  nodes: {
    heading: {
      ...nodes.heading,
      attributes: {
        level: { type: Number, required: true },
        anchor: { type: String },
        // The level is the page's outline (screen readers navigate by it); size="small" draws a
        // heading smaller than its level, so the outline can be right without changing the look.
        size: { type: String, matches: ['', 'small'] },
      },
      // An explicit anchor (the target of in-page links) wins over the id made from the words.
      // Small headings are the front page's topics, not sections of a text.
      transform(node, config) {
        const { level, anchor, size } = node.transformAttributes(config);
        const id = anchor ?? headingId(node);
        const children = node.transformChildren(config);
        return new Markdoc.Tag(
          `h${level}`,
          { ...(id && { id }), ...(size === 'small' && { class: 'heading-small' }) },
          id && size !== 'small' ? [...children, headingLink(id)] : children,
        );
      },
    },
    link: { ...nodes.link, render: component('./src/components/content/ContentLink.astro') },
    table: { ...nodes.table, render: component('./src/components/content/ContentTable.astro') },
    thead,
    td,
  },
  tags: {
    // Colour marks: the taught letter/vowel, de-emphasised context, silent letters.
    highlight: styled('span', 'mark-highlight'),
    muted: styled('span', 'mark-muted'),
    silent: styled('span', 'mark-silent'),
    // A paseq (׀), drawn hollow so it isn't read as the line of a מונח לגרמיה (Arye, 2026-10-28).
    paseq: styled('span', 'mark-paseq'),
    kbd: styled('kbd', 'content-kbd'),
    audio: {
      render: component('./src/components/content/AudioButton.astro'),
      // label: set by the `td` transform (src/lib/markdoc-tables.mjs), not written in content.
      attributes: { src: { type: String, required: true }, label: { type: String } },
      selfClosing: true,
    },
    // A hidden explanation within a sentence, or (collapse-block) whole hidden paragraphs.
    collapse: collapse(true),
    'collapse-block': collapse(false),
    youtube: {
      render: component('./src/components/content/YouTube.astro'),
      attributes: { videoId: { type: String, required: true } },
      selfClosing: true,
    },
    // A picture from src/assets/posts/, with an optional dark-mode version.
    screenshot: {
      render: component('./src/components/content/Screenshot.astro'),
      attributes: {
        light: { type: String, required: true },
        dark: { type: String },
        alt: { type: String, required: true },
      },
      selfClosing: true,
    },
    // The trope quiz (src/components/TropeQuiz.tsx), on the page "זיהוי טעמים".
    'trope-quiz': {
      render: component('./src/components/content/TropeQuiz.astro'),
      selfClosing: true,
    },
    // The niqqud quiz (src/components/NiqqudQuiz.tsx), on the page "זיהוי ניקוד".
    'niqqud-quiz': {
      render: component('./src/components/content/NiqqudQuiz.astro'),
      selfClosing: true,
    },
    // The vowel-class quiz (src/components/VowelClassQuiz.tsx), on the page "סוג התנועה".
    'vowel-classes': {
      render: component('./src/components/content/VowelClassQuiz.astro'),
      selfClosing: true,
    },
    // The qamats quiz (src/components/QamatsQuiz.tsx), on the page "קמץ גדול או קטן".
    'qamats-quiz': {
      render: component('./src/components/content/QamatsQuiz.astro'),
      selfClosing: true,
    },
    // The servant quiz (src/components/ServantQuiz.tsx), on the page "זיהוי משרתים".
    'servant-quiz': {
      render: component('./src/components/content/ServantQuiz.astro'),
      selfClosing: true,
    },
    // The dagesh quiz (src/components/DageshQuiz.tsx), on the page "דגש חזק או קל".
    'dagesh-quiz': {
      render: component('./src/components/content/DageshQuiz.astro'),
      selfClosing: true,
    },
    // The "why" shva quiz (src/components/ShvaWhyQuiz.tsx), on the page "למה השווא נע" (a tag
    // name has at most one hyphen).
    'shva-why': {
      render: component('./src/components/content/ShvaWhyQuiz.astro'),
      selfClosing: true,
    },
    // The "why" qamats quiz (src/components/QamatsWhyQuiz.tsx), on the page "למה הקמץ קטן" (a
    // tag name has at most one hyphen).
    'qamats-why': {
      render: component('./src/components/content/QamatsWhyQuiz.astro'),
      selfClosing: true,
    },
    // The shva quiz (src/components/ShvaQuiz.tsx), on the page "שווא נע או נח".
    'shva-quiz': {
      render: component('./src/components/content/ShvaQuiz.astro'),
      selfClosing: true,
    },
    // The sign quiz (src/components/SignQuiz.tsx), on the page "סימן הטעם".
    'sign-quiz': {
      render: component('./src/components/content/SignQuiz.astro'),
      selfClosing: true,
    },
    // Every quiz, with the learner's results (src/components/QuizSummary.tsx), on "חידונים".
    'quiz-summary': {
      render: component('./src/components/content/QuizSummary.astro'),
      selfClosing: true,
    },
    // A menu section's pages (src/components/content/SectionPages.astro), on its own page.
    'section-pages': {
      render: component('./src/components/content/SectionPages.astro'),
      selfClosing: true,
    },
    // A nested list of links shown as rows of choices (book, then parasha, then reading).
    picker: {
      render: component('./src/components/content/ListPicker.astro'),
      attributes: { levels: { type: String }, chapters: { type: String } },
    },
    // A trope's name in the reader's tradition (src/data/tropes.json), or in one tradition.
    trope: {
      render: component('./src/components/content/TropeName.astro'),
      attributes: {
        name: { type: String, required: true },
        nusach: { type: String, matches: ['', 'ashkenazi', 'sephardi', 'yemenite'] },
        link: { type: Boolean },
      },
      selfClosing: true,
    },
    'latest-posts': {
      render: component('./src/components/content/LatestPosts.astro'),
      selfClosing: true,
    },
  },
});
