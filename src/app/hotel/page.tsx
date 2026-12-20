import type { Metadata } from 'next';
import HotelApp from '@/components/hotel/HotelApp';

export const metadata: Metadata = {
  title: 'Hotel dos Flashcards',
  description:
    'Plataforma interativa de organização, estudo e revisão de flashcards em forma de hotel arquitetônico.',
};

export default function HotelPage() {
  return <HotelApp />;
}
