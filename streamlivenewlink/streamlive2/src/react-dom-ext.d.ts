import 'react';

declare module 'react' {
  interface MediaHTMLAttributes<T> {
    referrerPolicy?: string;
  }
}
