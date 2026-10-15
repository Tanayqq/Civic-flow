import React from 'react';

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'subtle' | 'outline' | 'danger' | 'inverted';
  size?: 'sm' | 'md' | 'lg';
}

export const Button: React.FC<ButtonProps> = ({
  variant = 'primary',
  size = 'md',
  className = '',
  children,
  ...props
}) => {
  const baseClasses = 'inline-flex items-center justify-center font-medium rounded transition-colors focus:outline-none focus:ring-2 focus:ring-[#0078D4] focus:ring-offset-1 disabled:opacity-50 disabled:cursor-not-allowed';

  const sizeClasses = {
    sm: 'px-2.5 py-1 text-xs',
    md: 'px-4 py-2 text-sm',
    lg: 'px-5 py-2.5 text-base',
  };

  const variantClasses = {
    primary: 'bg-[#0078D4] text-white hover:bg-[#106EBE] active:bg-[#005A9E]',
    secondary: 'bg-[#E1DFDD] text-[#242424] hover:bg-[#D2D0CE] active:bg-[#C8C6C4]',
    subtle: 'bg-transparent text-[#242424] hover:bg-[#F3F2F1] active:bg-[#EDEBE9]',
    outline: 'bg-transparent border border-[#8A8886] text-[#242424] hover:bg-[#F3F2F1]',
    danger: 'bg-[#A80000] text-white hover:bg-[#8F0000]',
    inverted: 'bg-white text-[#0078D4] hover:bg-[#F3F2F1] hover:text-[#106EBE] active:bg-[#EDEBE9] focus:ring-white focus:ring-offset-[#0078D4]',
  };

  return (
    <button
      className={`${baseClasses} ${sizeClasses[size]} ${variantClasses[variant]} ${className}`}
      {...props}
    >
      {children}
    </button>
  );
};
