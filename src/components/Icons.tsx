import React from 'react';

interface IconProps {
  className?: string;
}

const baseProps = {
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: '1.85',
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
  'aria-hidden': true as const,
};

export const EyeIcon: React.FC<IconProps> = ({ className = 'w-4 h-4' }) => (
  <svg {...baseProps} className={className}>
    <path d="M2 12s3.8-6.5 10-6.5S22 12 22 12s-3.8 6.5-10 6.5S2 12 2 12z" />
    <circle cx="12" cy="12" r="3" />
  </svg>
);

export const GaugeIcon: React.FC<IconProps> = ({ className = 'w-4 h-4' }) => (
  <svg {...baseProps} className={className}>
    <path d="M4.5 17.5A9 9 0 1 1 19.5 17.5" />
    <path d="M12 13l4-4" />
    <circle cx="12" cy="13" r="1.5" />
  </svg>
);

export const ClipboardIcon: React.FC<IconProps> = ({ className = 'w-4 h-4' }) => (
  <svg {...baseProps} className={className}>
    <rect x="5" y="4" width="14" height="17" rx="2" />
    <path d="M9 4V2.5h6V4" />
    <path d="M9 10h6M9 14h6M9 18h4" />
  </svg>
);

export const QualityCheckIcon: React.FC<IconProps> = ({ className = 'w-4 h-4' }) => (
  <svg {...baseProps} className={className}>
    <path d="M12 3l8 4.5v9L12 21l-8-4.5v-9L12 3z" />
    <path d="M9 12l2 2 4-4" />
  </svg>
);

export const ChatWorkerIcon: React.FC<IconProps> = ({ className = 'w-4 h-4' }) => (
  <svg {...baseProps} className={className}>
    <path d="M4 6.5A2.5 2.5 0 0 1 6.5 4h11A2.5 2.5 0 0 1 20 6.5v7A2.5 2.5 0 0 1 17.5 16H10l-4.5 3.5V16A2.5 2.5 0 0 1 4 13.5v-7z" />
  </svg>
);

export const WrenchIcon: React.FC<IconProps> = ({ className = 'w-4 h-4' }) => (
  <svg {...baseProps} className={className}>
    <path d="M14.7 6.3a4 4 0 0 0-5.4 5.4L4 17l3 3 5.3-5.3a4 4 0 0 0 5.4-5.4l-2.2 2.2-2-2 2.2-2.2z" />
  </svg>
);

export const VolumeOnIcon: React.FC<IconProps> = ({ className = 'w-4 h-4' }) => (
  <svg {...baseProps} className={className}>
    <path d="M11 5L6 9H3v6h3l5 4V5z" />
    <path d="M15.5 8.5a5 5 0 0 1 0 7" />
    <path d="M18.5 6a8.5 8.5 0 0 1 0 12" />
  </svg>
);

export const VolumeOffIcon: React.FC<IconProps> = ({ className = 'w-4 h-4' }) => (
  <svg {...baseProps} className={className}>
    <path d="M11 5L6 9H3v6h3l5 4V5z" />
    <path d="M22 9l-6 6M16 9l6 6" />
  </svg>
);

export const CloseIcon: React.FC<IconProps> = ({ className = 'w-4 h-4' }) => (
  <svg {...baseProps} strokeWidth="2" className={className}>
    <path d="M18 6L6 18M6 6l12 12" />
  </svg>
);

export const RecenterIcon: React.FC<IconProps> = ({ className = 'w-4 h-4' }) => (
  <svg {...baseProps} className={className}>
    <circle cx="12" cy="12" r="3" />
    <path d="M12 3v3M12 18v3M3 12h3M18 12h3" />
  </svg>
);

export const FactoryIcon: React.FC<IconProps> = ({ className = 'w-4 h-4' }) => (
  <svg {...baseProps} className={className}>
    <path d="M3 21V9l6 4V9l6 4V4h6v17H3z" />
    <path d="M8 17h2M14 17h2" />
  </svg>
);

export const UsersIcon: React.FC<IconProps> = ({ className = 'w-4 h-4' }) => (
  <svg {...baseProps} className={className}>
    <circle cx="9" cy="8" r="3.2" />
    <path d="M3.5 19.5c.6-3.2 2.9-5 5.5-5s4.9 1.8 5.5 5" />
    <circle cx="16.8" cy="9.2" r="2.4" />
    <path d="M16.5 14.8c2 .3 3.6 1.7 4 4.2" />
  </svg>
);

export const UserHardhatIcon: React.FC<IconProps> = ({ className = 'w-4 h-4' }) => (
  <svg {...baseProps} className={className}>
    <path d="M6 10a6 6 0 0 1 12 0" />
    <path d="M4.5 10.5h15" />
    <path d="M12 4v3" />
    <path d="M7.5 11.5a4.5 4.5 0 0 0 9 0" />
    <path d="M5 20c1.2-2.6 3.8-4 7-4s5.8 1.4 7 4" />
  </svg>
);

export const CogIcon: React.FC<IconProps> = ({ className = 'w-4 h-4' }) => (
  <svg {...baseProps} className={className}>
    <circle cx="12" cy="12" r="3.2" />
    <path d="M12 3v2.2M12 18.8V21M3 12h2.2M18.8 12H21M5.6 5.6l1.6 1.6M16.8 16.8l1.6 1.6M18.4 5.6l-1.6 1.6M7.2 16.8l-1.6 1.6" />
  </svg>
);

export const GradCapIcon: React.FC<IconProps> = ({ className = 'w-4 h-4' }) => (
  <svg {...baseProps} className={className}>
    <path d="M2.5 9.5L12 5l9.5 4.5L12 14 2.5 9.5z" />
    <path d="M6 11.5v4.5c0 1.4 2.7 2.8 6 2.8s6-1.4 6-2.8v-4.5" />
    <path d="M21 10v5" />
  </svg>
);

export const FileTextIcon: React.FC<IconProps> = ({ className = 'w-4 h-4' }) => (
  <svg {...baseProps} className={className}>
    <path d="M6 3h8l4 4v14H6V3z" />
    <path d="M14 3v4h4" />
    <path d="M9 12h6M9 16h4" />
  </svg>
);

export const TruckIcon: React.FC<IconProps> = ({ className = 'w-4 h-4' }) => (
  <svg {...baseProps} className={className}>
    <path d="M2.5 6.5h11.5v9H2.5z" />
    <path d="M14 9.5h4.2l2.8 3v3H14v-6z" />
    <circle cx="6.5" cy="17.5" r="2" />
    <circle cx="17.5" cy="17.5" r="2" />
  </svg>
);

export const WalletIcon: React.FC<IconProps> = ({ className = 'w-4 h-4' }) => (
  <svg {...baseProps} className={className}>
    <rect x="3" y="6" width="18" height="13" rx="2" />
    <path d="M3 10h18" />
    <circle cx="16.5" cy="14.5" r="1.2" />
  </svg>
);

export const PackageIcon: React.FC<IconProps> = ({ className = 'w-4 h-4' }) => (
  <svg {...baseProps} className={className}>
    <path d="M12 3l8 4.5v9L12 21l-8-4.5v-9L12 3z" />
    <path d="M12 12l8-4.5M12 12v9M12 12L4 7.5" />
  </svg>
);

export const LayersIcon: React.FC<IconProps> = ({ className = 'w-4 h-4' }) => (
  <svg {...baseProps} className={className}>
    <path d="M12 4l9 4.5-9 4.5-9-4.5L12 4z" />
    <path d="M3 12.5l9 4.5 9-4.5" />
    <path d="M3 16.5l9 4.5 9-4.5" />
  </svg>
);

export const BuildingIcon: React.FC<IconProps> = ({ className = 'w-4 h-4' }) => (
  <svg {...baseProps} className={className}>
    <rect x="4" y="4" width="16" height="17" rx="1.5" />
    <path d="M9 21v-4h6v4" />
    <path d="M8 8h2M14 8h2M8 12h2M14 12h2" />
  </svg>
);

export const SlidersIcon: React.FC<IconProps> = ({ className = 'w-4 h-4' }) => (
  <svg {...baseProps} className={className}>
    <path d="M4 7h16M4 17h16" />
    <circle cx="9" cy="7" r="2.2" fill="#121823" />
    <circle cx="15" cy="17" r="2.2" fill="#121823" />
  </svg>
);

export const AlertTriangleIcon: React.FC<IconProps> = ({ className = 'w-4 h-4' }) => (
  <svg {...baseProps} className={className}>
    <path d="M12 3.5L21 19H3L12 3.5z" />
    <path d="M12 10v4M12 16.8v.4" />
  </svg>
);

export const BellIcon: React.FC<IconProps> = ({ className = 'w-4 h-4' }) => (
  <svg {...baseProps} className={className}>
    <path d="M18 16H6c1.2-1.4 1.8-3 1.8-5.5a4.2 4.2 0 1 1 8.4 0c0 2.5.6 4.1 1.8 5.5z" />
    <path d="M10 19a2 2 0 0 0 4 0" />
  </svg>
);

export const PlayIcon: React.FC<IconProps> = ({ className = 'w-4 h-4' }) => (
  <svg {...baseProps} className={className}>
    <polygon points="7,5 19,12 7,19" fill="currentColor" stroke="none" />
  </svg>
);

export const ChevronDownIcon: React.FC<IconProps> = ({ className = 'w-4 h-4' }) => (
  <svg {...baseProps} className={className}>
    <path d="M6 9l6 6 6-6" />
  </svg>
);

export const ChevronUpIcon: React.FC<IconProps> = ({ className = 'w-4 h-4' }) => (
  <svg {...baseProps} className={className}>
    <path d="M18 15l-6-6-6 6" />
  </svg>
);

export const ClockIcon: React.FC<IconProps> = ({ className = 'w-4 h-4' }) => (
  <svg {...baseProps} className={className}>
    <circle cx="12" cy="12" r="8.5" />
    <path d="M12 7.5V12l3 2" />
  </svg>
);

export const CoinIcon: React.FC<IconProps> = ({ className = 'w-4 h-4' }) => (
  <svg {...baseProps} className={className}>
    <circle cx="12" cy="12" r="8.5" />
    <path d="M14.5 9.2c-.6-.7-1.5-1-2.5-1-1.5 0-2.5.8-2.5 1.9 0 2.2 5 1.5 5 3.8 0 1.2-1 2-2.6 2-1.2 0-2.1-.4-2.7-1.1" />
    <path d="M12 6.8v10.4" />
  </svg>
);

export const LockIcon: React.FC<IconProps> = ({ className = 'w-4 h-4' }) => (
  <svg {...baseProps} className={className}>
    <rect x="5" y="11" width="14" height="9.5" rx="2" />
    <path d="M8 11V7.8a4 4 0 0 1 8 0V11" />
    <circle cx="12" cy="15.5" r="1" fill="currentColor" stroke="none" />
  </svg>
);

export const CheckIcon: React.FC<IconProps> = ({ className = 'w-4 h-4' }) => (
  <svg {...baseProps} strokeWidth="2.3" className={className}>
    <path d="M5 12.5l4.5 4.5L19 7.5" />
  </svg>
);

export const WingExpandIcon: React.FC<IconProps> = ({ className = 'w-4 h-4' }) => (
  <svg {...baseProps} className={className}>
    <rect x="3" y="6" width="9" height="12" rx="1.5" />
    <path d="M12 8h8v8h-8" strokeDasharray="2.5 2" />
    <path d="M14.5 12h4.5M17 9.5L19.5 12 17 14.5" />
  </svg>
);

export const ProductIcon: React.FC<{ productId: string; className?: string }> = ({
  productId,
  className = 'w-5 h-5',
}) => {
  switch (productId) {
    case 'reinforced_panel':
      return (
        <svg {...baseProps} className={className}>
          <rect x="4" y="5" width="16" height="14" rx="2" />
          <path d="M8 9h8M8 12h8M8 15h8" />
          <circle cx="6.5" cy="7.5" r="0.7" fill="currentColor" stroke="none" />
          <circle cx="17.5" cy="16.5" r="0.7" fill="currentColor" stroke="none" />
        </svg>
      );
    case 'precision_assembly':
      return (
        <svg {...baseProps} className={className}>
          <circle cx="12" cy="12" r="7.5" />
          <circle cx="12" cy="12" r="2.8" />
          <path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2" />
        </svg>
      );
    case 'automotive_module':
      return (
        <svg {...baseProps} className={className}>
          <path d="M4 13.5l2.5-5h11l2.5 5v4.5H4v-4.5z" />
          <circle cx="7.8" cy="18" r="1.8" />
          <circle cx="16.2" cy="18" r="1.8" />
          <path d="M7.5 13h9" />
        </svg>
      );
    case 'smart_enclosure':
      return (
        <svg {...baseProps} className={className}>
          <rect x="5" y="3.5" width="14" height="17" rx="2" />
          <rect x="8" y="6.5" width="8" height="5" rx="1" />
          <path d="M8.5 15h4M15.5 15h.5" />
          <circle cx="15.5" cy="15" r="0.8" fill="currentColor" stroke="none" />
        </svg>
      );
    case 'basic_component':
    default:
      return (
        <svg {...baseProps} className={className}>
          <path d="M6 5h5v9h7v5H6V5z" />
          <circle cx="8.5" cy="8" r="0.9" fill="currentColor" stroke="none" />
          <circle cx="15.5" cy="16.5" r="0.9" fill="currentColor" stroke="none" />
        </svg>
      );
  }
};

