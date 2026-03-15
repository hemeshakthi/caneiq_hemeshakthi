'use client';

import { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Loader2, WifiOff } from 'lucide-react';
import { healthApi } from '@/lib/api';

const RETRY_MS = 10_000;

export default function OfflineIndicator() {
  const [offline, setOffline] = useState(false);
  const [retrying, setRetrying] = useState(false);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;

    async function check() {
      try {
        await healthApi.check();
        setOffline(false);
      } catch {
        setOffline(true);
      }
      timer = setTimeout(check, RETRY_MS);
    }

    // First check after 3s (let page settle)
    timer = setTimeout(() => {
      setRetrying(true);
      check().finally(() => setRetrying(false));
    }, 3000);

    return () => clearTimeout(timer);
  }, []);

  return (
    <AnimatePresence>
      {offline && (
        <motion.div
          initial={{ y: -48, opacity: 0 }}
          animate={{ y: 0,   opacity: 1 }}
          exit={{    y: -48, opacity: 0 }}
          transition={{ type: 'spring', stiffness: 300, damping: 28 }}
          className="fixed left-60 right-0 top-14 z-40 flex items-center justify-center gap-2 border-b border-amber-500/30 bg-amber-500/10 py-2 text-xs font-semibold text-amber-400 backdrop-blur-sm"
        >
          <WifiOff className="h-3.5 w-3.5" />
          Backend connection lost. Retrying…
          {retrying && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
        </motion.div>
      )}
    </AnimatePresence>
  );
}
