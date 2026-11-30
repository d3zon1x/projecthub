import { memo, use } from 'react';
import Markdown, { type Components } from 'react-markdown';
import rehypeHighlight from 'rehype-highlight';
import rehypeSanitize, { defaultSchema } from 'rehype-sanitize';
import remarkGfm from 'remark-gfm';

import { AttachmentImage } from '@/features/attachments/components/AttachmentImage';
import { AttachmentLink } from '@/features/attachments/components/AttachmentLink';
import { attachmentIdFromUrl } from '@/features/attachments/lib/attachmentUrl';
import { isExternalLink } from '@/lib/links';

import { PublicAttachmentUrlContext } from '../lib/publicAttachments';

/**
 * remark-gfm already prefixes every id it derives from user text (footnotes) with `user-content-`,
 * and raw HTML is skipped, so users cannot set ids. Letting the sanitiser prefix them again would
 * break footnote links (`#user-content-fn-1` pointing at `user-content-user-content-fn-1`).
 */
const sanitizeSchema = { ...defaultSchema, clobberPrefix: '' };

const components: Components = {
  img: function Image({ src, alt = '', title }) {
    const publicUrl = use(PublicAttachmentUrlContext);
    const source = typeof src === 'string' ? src : undefined;
    const attachmentId = attachmentIdFromUrl(source);
    if (attachmentId !== null && publicUrl) {
      return <img src={publicUrl(attachmentId)} alt={alt} title={title} loading="lazy" />;
    }
    if (attachmentId !== null) {
      return <AttachmentImage attachmentId={attachmentId} alt={alt} title={title} />;
    }
    return <img src={source} alt={alt} title={title} loading="lazy" referrerPolicy="no-referrer" />;
  },
  // `node` is react-markdown's syntax tree node; every other prop passed the sanitiser.
  a: function Link({ node, href, children, ...attributes }) {
    const publicUrl = use(PublicAttachmentUrlContext);
    const attachmentId = attachmentIdFromUrl(href);
    if (attachmentId !== null && publicUrl) {
      return (
        <a {...attributes} href={publicUrl(attachmentId)} download>
          {children}
        </a>
      );
    }
    if (href && attachmentId !== null) {
      const filename = typeof children === 'string' ? children : 'attachment';
      return (
        <AttachmentLink attachmentId={attachmentId} href={href} filename={filename}>
          {children}
        </AttachmentLink>
      );
    }
    if (href?.startsWith('#')) {
      // In-page links (footnotes) scroll inside the preview instead of changing the URL.
      return (
        <a
          {...attributes}
          href={href}
          onClick={(event) => {
            event.preventDefault();
            document.getElementById(decodeURIComponent(href.slice(1)))?.scrollIntoView();
          }}
        >
          {children}
        </a>
      );
    }
    const external = isExternalLink(href);
    return (
      <a
        {...attributes}
        href={href}
        {...(external ? { target: '_blank', rel: 'noopener noreferrer nofollow' } : {})}
      >
        {children}
      </a>
    );
  },
};

/**
 * Renders a page's Markdown safely: raw HTML is skipped, the HTML tree is sanitised with the
 * default (GitHub-like) schema, and only then are code blocks highlighted.
 */
export const MarkdownPreview = memo(function MarkdownPreview({ content }: { content: string }) {
  return (
    <div className="prose">
      <Markdown
        skipHtml
        remarkPlugins={[remarkGfm]}
        rehypePlugins={[
          [rehypeSanitize, sanitizeSchema],
          [rehypeHighlight, { detect: false }],
        ]}
        components={components}
      >
        {content}
      </Markdown>
    </div>
  );
});
