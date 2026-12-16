import React from 'react';

interface RichMessageTextProps {
  text: string;
  onSmartLinkTap: (type: 'phone' | 'ussd' | 'calendar', val: string) => void;
}

const TOKEN_REGEX =
  /(\+\d{8,15}|\b0[789][01]\d{8}\b|\*[0-9*#]+#|\b\d{1,2}\/\d{1,2}\/\d{2,4}\b(?:\s+at\s+\d{1,2}:\d{2}\s?(?:AM|PM))?|\b\d{1,2}\/\d{1,2}\b(?:\s+at\s+\d{1,2}:\d{2})?)/gi;

export const RichMessageText: React.FC<RichMessageTextProps> = ({
  text,
  onSmartLinkTap,
}) => {
  if (!text) return null;

  const nodes: React.ReactNode[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  const regex = new RegExp(TOKEN_REGEX.source, 'gi');

  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(text.slice(lastIndex, match.index));
    }
    const token = match[0];
    let linkType: 'phone' | 'ussd' | 'calendar' = 'calendar';
    if (token.startsWith('*') && token.endsWith('#')) {
      linkType = 'ussd';
    } else if (/^\+?\d/.test(token) && !token.includes('/') && !token.includes(':')) {
      linkType = 'phone';
    }

    nodes.push(
      <span
        key={`${match.index}-${token}`}
        role="button"
        tabIndex={0}
        className="sms-link"
        onClick={(e) => {
          e.stopPropagation();
          onSmartLinkTap(linkType, token);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            e.stopPropagation();
            onSmartLinkTap(linkType, token);
          }
        }}
      >
        {token}
      </span>
    );
    lastIndex = match.index + token.length;
  }

  if (lastIndex < text.length) {
    nodes.push(text.slice(lastIndex));
  }

  return <>{nodes}</>;
};
