import { memo } from 'react';
import Markdown, { type Components } from 'react-markdown';
import rehypeHighlight from 'rehype-highlight';
import rehypeSanitize from 'rehype-sanitize';
import remarkGfm from 'remark-gfm';

import { AttachmentImage } from '@/features/attachments/components/AttachmentImage';
import { AttachmentLink } from '@/features/attachments/components/AttachmentLink';
import { attachmentIdFromUrl } from '@/features/attachments/lib/attachmentUrl';

const components: Components = {
  img: ({ src, alt = '', title }) => {
    const source = typeof src === 'string' ? src : undefined;
    const attachmentId = attachmentIdFromUrl(source);
    if (attachmentId !== null) {
      return <AttachmentImage attachmentId={attachmentId} alt={alt} title={title} />;
    }
    return <img src={source} alt={alt} title={title} loading="lazy" referrerPolicy="no-referrer" />;
  },
  a: ({ href, children, title }) => {
    const attachmentId = attachmentIdFromUrl(href);
    if (href && attachmentId !== null) {
      const filename = typeof children === 'string' ? children : 'attachment';
      return (
        <AttachmentLink attachmentId={attachmentId} href={href} filename={filename}>
          {children}
        </AttachmentLink>
      );
    }
    const external = href !== undefined && /^https?:\/\//i.test(href);
    return (
      <a
        href={href}
        title={title}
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
        rehypePlugins={[rehypeSanitize, [rehypeHighlight, { detect: false }]]}
        components={components}
      >
        {content}
      </Markdown>
    </div>
  );
});
