import { notFound } from 'next/navigation';
import TestParserClient from './TestParserClient';

// Dev-only tool: hidden in production.
export default function TestParserPage() {
  if (process.env.NODE_ENV === 'production') notFound();
  return <TestParserClient />;
}
