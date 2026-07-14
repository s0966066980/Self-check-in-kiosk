import { ChevronRight } from "lucide-react";
import type { ButtonHTMLAttributes } from "react";

type PrimaryActionButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  children: string;
};

export function PrimaryActionButton({
  children,
  className = "",
  ...buttonProps
}: PrimaryActionButtonProps) {
  return (
    <button className={`primary-action ${className}`.trim()} type="button" {...buttonProps}>
      <span>{children}</span>
      <ChevronRight aria-hidden="true" size={26} strokeWidth={2.6} />
    </button>
  );
}
