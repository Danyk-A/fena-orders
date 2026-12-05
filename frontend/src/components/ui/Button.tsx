import type { ButtonHTMLAttributes } from 'react';

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'default' | 'primary' | 'link';
  block?: boolean;
}

const VARIANT_CLASS = { default: 'button', primary: 'button button--primary', link: 'link-button' } as const;

export function Button({ variant = 'default', block = false, className, type = 'button', ...props }: ButtonProps) {
  const classes = [VARIANT_CLASS[variant], block && 'button--block', className].filter(Boolean).join(' ');
  return <button type={type} className={classes} {...props} />;
}
