import React from 'react';

interface AvatarCircleProps {
  color?: string;
  size?: number;
  label?: string;
  badgeOnGojira?: boolean;
}

export const AvatarCircle: React.FC<AvatarCircleProps> = ({
  color = '#58b368',
  size = 46,
  badgeOnGojira = false,
}) => {
  const iconSize = Math.round(size * 0.56);
  return (
    <div
      className="relative rounded-full flex items-center justify-center shrink-0 shadow-2xs"
      style={{ width: `${size}px`, height: `${size}px`, backgroundColor: color }}
    >
      <svg width={iconSize} height={iconSize} viewBox="0 0 24 24" fill="#ffffff">
        <path d="M12 12c2.76 0 5-2.24 5-5s-2.24-5-5-5-5 2.24-5 5 2.24 5 5 5zm0 2c-3.33 0-10 1.67-10 5v2h20v-2c0-3.33-6.67-5-10-5z" />
      </svg>
      {badgeOnGojira && (
        <span
          title="Active on GoJiRa"
          className="absolute -bottom-0.5 -right-0.5 w-3.5 h-3.5 rounded-full bg-[#2c7a47] border-2 border-[#fffaf9]"
        />
      )}
    </div>
  );
};
