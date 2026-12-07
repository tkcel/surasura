import { Header } from "../components/Header";
import { Hero } from "../components/sections/Hero";
import { HowItWorks } from "../components/sections/HowItWorks";
import { Features } from "../components/sections/Features";
import { SuperMode } from "../components/sections/SuperMode";
import { Pricing } from "../components/sections/Pricing";
import { CTA } from "../components/sections/CTA";
import { Footer } from "../components/Footer";

export default function HomePage() {
  return (
    <div className="min-h-screen bg-nm-surface text-gray-900">
      <Header />
      <main>
        <Hero />
        <HowItWorks />
        <SuperMode />
        <Features />
        <Pricing />
        <CTA />
      </main>
      <Footer />
    </div>
  );
}
