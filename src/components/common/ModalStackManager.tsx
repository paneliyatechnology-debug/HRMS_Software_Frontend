'use client';

import { useEffect } from 'react';

/**
 * Ensures that whenever a new modal/popup (`fixed inset-0`) mounts while another
 * popup is already open, the newly opened popup always receives a higher z-index
 * so it never appears behind an existing popup.
 */
export const ModalStackManager: React.FC = () => {
  useEffect(() => {
    if (typeof document === 'undefined' || typeof MutationObserver === 'undefined') return;

    const isModalOverlay = (el: Element): el is HTMLElement => {
      if (!(el instanceof HTMLElement)) return false;
      const cls = el.className;
      if (typeof cls !== 'string') return false;
      if (!cls.includes('fixed') || !cls.includes('inset-0')) return false;
      if (!/\bz-/.test(cls)) return false;
      if (cls.includes('pointer-events-none')) return false;
      // Ignore full-page layouts or non-modal background wrappers
      if (el.id === 'hrms-toast-root' || el.dataset.noStack !== undefined) return false;
      const rect = el.getBoundingClientRect();
      return rect.width > 200 && rect.height > 200;
    };

    const getNumericZ = (el: HTMLElement): number => {
      const inline = parseInt(el.style.zIndex || '', 10);
      if (!Number.isNaN(inline)) return inline;
      const computed = parseInt(window.getComputedStyle(el).zIndex || '', 10);
      return Number.isNaN(computed) ? 50 : computed;
    };

    const getMaxOpenModalZ = (exclude?: HTMLElement): number => {
      let maxZ = 100;
      const candidates = document.querySelectorAll('.fixed.inset-0');
      candidates.forEach((node) => {
        if (node === exclude) return;
        if (!isModalOverlay(node)) return;
        const z = getNumericZ(node);
        if (z < 90000 && z > maxZ) {
          maxZ = z;
        }
      });
      return maxZ;
    };

    const promoteNode = (node: Node) => {
      if (!(node instanceof HTMLElement)) return;
      if (isModalOverlay(node)) {
        const currentZ = getNumericZ(node);
        const maxZ = getMaxOpenModalZ(node);
        if (currentZ <= maxZ) {
          node.style.zIndex = String(maxZ + 20);
        }
      }
      // Also check direct/nested modal overlays inside newly mounted subtrees
      const nested = node.querySelectorAll?.('.fixed.inset-0');
      nested?.forEach((child) => {
        if (isModalOverlay(child)) {
          const currentZ = getNumericZ(child);
          const maxZ = getMaxOpenModalZ(child);
          if (currentZ <= maxZ) {
            child.style.zIndex = String(maxZ + 20);
          }
        }
      });
    };

    const observer = new MutationObserver((mutations) => {
      for (const m of mutations) {
        if (m.type === 'childList') {
          m.addedNodes.forEach(promoteNode);
        }
      }
    });

    observer.observe(document.body, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, []);

  return null;
};
