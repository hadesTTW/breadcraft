const fs = require('fs');
const path = require('path');
const mammoth = require('mammoth');

const sourcePath = path.resolve('d:/Projects/breadcraft/On the Coast.docx');
const templatePath = path.join(__dirname, 'manifesto', 'index.html');
const outputDir = path.join(__dirname, 'coast');
const outputPath = path.join(outputDir, 'index.html');
const bannerPath = path.join(outputDir, 'banner.png');

const STORY_TITLE = 'On the Coast';
const STORY_YEAR = '2023';
const STORY_URL = 'https://antiai.info/coast/';

function stripTags(html) {
  return html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
}

function slugifyHeadingText(text) {
  return text
    .toLowerCase()
    .replace(/&[a-z0-9#]+;/gi, ' ')
    .replace(/[^a-z0-9]+/g, '')
    .trim() || 'section';
}

function assignReadableHeadingIds(html) {
  const usedSlugs = new Map();

  return html.replace(/<h([234])>([\s\S]*?)<\/h\1>/gi, (match, level, innerHtml) => {
    const withoutAnchorOnly = innerHtml.replace(/^\s*<a id="[^"]*"><\/a>\s*/i, '');
    const plainText = stripTags(withoutAnchorOnly);

    if (!plainText) {
      return `<h${level}>${withoutAnchorOnly}</h${level}>`;
    }

    const baseSlug = slugifyHeadingText(plainText);
    const nextCount = (usedSlugs.get(baseSlug) || 0) + 1;
    usedSlugs.set(baseSlug, nextCount);
    const slug = nextCount === 1 ? baseSlug : `${baseSlug}${nextCount}`;

    return `<h${level} id="${slug}">${withoutAnchorOnly}</h${level}>`;
  });
}

function shiftHeadingLevels(html) {
  return html
    .replace(/<h([123])(\b[^>]*)>/gi, (match, level, attrs) => `<h${Number(level) + 1}${attrs}>`)
    .replace(/<\/h([123])>/gi, (match, level) => `</h${Number(level) + 1}>`);
}

function consumeLeadingParagraph(html) {
  const match = html.match(/^\s*<p>([\s\S]*?)<\/p>\s*/i);

  if (!match) {
    return null;
  }

  return {
    innerHtml: match[1],
    text: stripTags(match[1]),
    remainingHtml: html.slice(match[0].length)
  };
}

function consumeStoryFrontMatter(html) {
  let remainingHtml = html.replace(/^\s*(<p>\s*<\/p>\s*)+/i, '');
  const pieces = [];

  while (pieces.length < 4) {
    const paragraph = consumeLeadingParagraph(remainingHtml);

    if (!paragraph) {
      break;
    }

    pieces.push(paragraph);
    remainingHtml = paragraph.remainingHtml;
  }

  remainingHtml = remainingHtml.replace(/^\s*(<p>\s*<\/p>\s*)+/i, '');

  const [act, title, quote, attribution] = pieces;
  const frontMatter = {
    actHtml: '',
    quoteHtml: '',
    attributionHtml: '',
    remainingHtml: html
  };

  if (!act || !title) {
    return frontMatter;
  }

  if (title.text.toLowerCase() !== STORY_TITLE.toLowerCase()) {
    return frontMatter;
  }

  frontMatter.actHtml = act.innerHtml;
  frontMatter.quoteHtml = quote ? quote.innerHtml : '';
  frontMatter.attributionHtml = attribution ? attribution.innerHtml : '';
  frontMatter.remainingHtml = remainingHtml;

  return frontMatter;
}

function cleanupStoryHtml(html) {
  return html
    .replace(/<a href="https:\/\/docs\.google\.com\/document\/d\/[^"]*">([\s\S]*?)<\/a>/gi, '$1')
    .replace(/<img[^>]*class="remove-me"[^>]*>/gi, '')
    .replace(/<h[123]>\s*(?:<a id="[^"]*"><\/a>\s*)?<\/h[123]>/gi, '')
    .replace(/^\s*(<p>\s*<\/p>\s*)+/i, '')
    .trim();
}

function buildDescription(html) {
  const paragraphMatches = html.match(/<p>[\s\S]*?<\/p>/gi) || [];

  for (const paragraph of paragraphMatches) {
    const text = stripTags(paragraph);
    if (text.length < 80) {
      continue;
    }

    return text.slice(0, 157).trimEnd() + '...';
  }

  return 'A story by Zhao Levi.';
}

function updateMetadata(templateHtml, description, imageUrl) {
  return templateHtml
    .replace(/<meta name="description" content="[^"]*" \/>/, `<meta name="description" content="${description}" />`)
    .replace(/<link rel="canonical" href="[^"]*" \/>/, `<link rel="canonical" href="${STORY_URL}" />`)
    .replace(/<meta property="og:title" content="[^"]*" \/>/, `<meta property="og:title" content="${STORY_TITLE}" />`)
    .replace(/<meta property="og:description" content="[^"]*" \/>/, `<meta property="og:description" content="${description}" />`)
    .replace(/<meta property="og:url" content="[^"]*" \/>/, `<meta property="og:url" content="${STORY_URL}" />`)
    .replace(/<meta property="og:image" content="[^"]*" \/>/, `<meta property="og:image" content="${imageUrl}" />`)
    .replace(/<meta name="twitter:title" content="[^"]*" \/>/, `<meta name="twitter:title" content="${STORY_TITLE}" />`)
    .replace(/<meta name="twitter:description" content="[^"]*" \/>/, `<meta name="twitter:description" content="${description}" />`)
    .replace(/<meta name="twitter:image" content="[^"]*" \/>/, `<meta name="twitter:image" content="${imageUrl}" />`)
    .replace(/<title>[\s\S]*?<\/title>/, `<title>${STORY_TITLE}</title>`);
}

function updateHeader(templateHtml) {
  return templateHtml
    .replace('<h1>The Anti-AI Manifesto</h1>', `<h1>${STORY_TITLE}</h1>`)
    .replace('<span class="date">Last updated: March 2026</span>', `<span class="date">${STORY_YEAR}</span>`)
    .replace(
      /<nav class="top-links" aria-label="Navigation">[\s\S]*?<\/nav>/,
      `<nav class="top-links" aria-label="Navigation">
        <a href="/">Main Page</a>
        <a href="../manifesto/">Manifesto</a>
      </nav>`
    );
}

if (!fs.existsSync(sourcePath)) {
  console.error(`Error: Source file not found at ${sourcePath}`);
  process.exit(1);
}

if (!fs.existsSync(templatePath)) {
  console.error(`Error: Template file not found at ${templatePath}`);
  process.exit(1);
}

fs.mkdirSync(outputDir, { recursive: true });

let firstImage = null;
let imageCount = 0;

const options = {
  styleMap: [
    "p[style-name='Title'] => h1:fresh",
    "p[style-name='Heading 1'] => h1:fresh",
    "p[style-name='Heading 2'] => h2:fresh",
    "p[style-name='Heading 3'] => h3:fresh",
    "p[style-name='Quote'] => blockquote:fresh"
  ],
  convertImage: mammoth.images.imgElement(function(image) {
    return image.read('base64').then(function(imageBuffer) {
      imageCount += 1;

      if (imageCount === 1) {
        firstImage = {
          buffer: Buffer.from(imageBuffer, 'base64'),
          contentType: image.contentType || 'image/png'
        };

        return {
          src: 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7',
          class: 'remove-me'
        };
      }

      return {
        src: `data:${image.contentType || 'image/png'};base64,${imageBuffer}`
      };
    });
  })
};

mammoth.convertToHtml({ path: sourcePath }, options)
  .then(function(result) {
    if (result.messages.length > 0) {
      console.log('Conversion warnings:', result.messages);
    }

    let storyHtml = cleanupStoryHtml(result.value);
    const frontMatter = consumeStoryFrontMatter(storyHtml);

    storyHtml = shiftHeadingLevels(frontMatter.remainingHtml);
    storyHtml = assignReadableHeadingIds(storyHtml);

    const introParts = [];

    if (frontMatter.actHtml) {
      introParts.push(`<h2>${frontMatter.actHtml}</h2>`);
    }

    if (firstImage) {
      fs.writeFileSync(bannerPath, firstImage.buffer);
      introParts.push('<img src="banner.png" alt="Story banner" style="width: 100%; height: auto; display: block; margin: 0 auto 30px;">');
    }

    if (frontMatter.quoteHtml) {
      introParts.push(`<p style="text-align:center; text-indent: 0;"><em>${frontMatter.quoteHtml}</em></p>`);
    }

    if (frontMatter.attributionHtml) {
      introParts.push(`<p style="text-align:center; text-indent: 0;">${frontMatter.attributionHtml}</p>`);
    }

    const finalArticleHtml = `<article>\n${introParts.join('\n')}\n${storyHtml}\n</article>`;
    const description = buildDescription(storyHtml);
    const imageUrl = firstImage ? `${STORY_URL}banner.png` : 'https://antiai.info/Star And Antlers.png';

    let templateHtml = fs.readFileSync(templatePath, 'utf8');
    templateHtml = updateMetadata(templateHtml, description, imageUrl);
    templateHtml = updateHeader(templateHtml);
    templateHtml = templateHtml.replace(/<article>[\s\S]*?<\/article>/, finalArticleHtml);

    fs.writeFileSync(outputPath, templateHtml);
    console.log(`Successfully updated ${outputPath}`);
  })
  .catch(function(error) {
    console.error('Error converting DOCX:', error);
    process.exit(1);
  });
