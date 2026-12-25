const base = {
  width: 20, height: 20, viewBox: "0 0 24 24", fill: "none",
  stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const, "aria-hidden": true,
};
export const LockIcon = () => (<svg {...base}><rect x="5" y="11" width="14" height="9" rx="2" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></svg>);
export const CheckIcon = () => (<svg {...base}><path d="m5 12.5 4.5 4.5L19 7.5" /></svg>);
export const GridIcon = () => (<svg {...base}><rect x="4" y="4" width="7" height="7" rx="1.5" /><rect x="13" y="4" width="7" height="7" rx="1.5" /><rect x="4" y="13" width="7" height="7" rx="1.5" /><rect x="13" y="13" width="7" height="7" rx="1.5" /></svg>);
export const LinkIcon = () => (<svg {...base}><path d="M10 14a4 4 0 0 0 6 .4l3-3a4 4 0 1 0-5.6-5.6l-1.7 1.7" /><path d="M14 10a4 4 0 0 0-6-.4l-3 3a4 4 0 1 0 5.6 5.6l1.7-1.7" /></svg>);
export const ReceiptIcon = () => (<svg {...base}><path d="M6 3h12v18l-2-1.5L14 21l-2-1.5L10 21l-2-1.5L6 21Z" /><path d="M9 8h6M9 12h6" /></svg>);
export const WalletIcon = () => (<svg {...base}><rect x="3" y="6" width="18" height="13" rx="2.5" /><path d="M3 10h18" /><circle cx="16.5" cy="15" r="1" fill="currentColor" stroke="none" /></svg>);
export const SearchIcon = () => (<svg {...base}><circle cx="11" cy="11" r="7" /><path d="m20 20-3.8-3.8" /></svg>);
export const HomeIcon = () => (<svg {...base}><path d="m4 11 8-7 8 7" /><path d="M6 9.5V20h12V9.5" /></svg>);
export const PlusIcon = () => (<svg {...base}><path d="M12 5v14M5 12h14" /></svg>);
