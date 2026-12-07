# Roadmap

1. **Data spike:** Porkbun prices; merge the IANA and ICANN files with them into one
   `data/out/tlds.json`; parent-company mapping for the ~30 largest operator entities.
2. **Registrations:** ccTLD counts by hand for the top ~30. Scheduled job that re-runs the
   pipeline and commits `data/out/`.
3. **Frontend decision** and first version: galaxy + side panel + table, deployed to
   everydomain.space.
4. **Depth:** popularity (Cloudflare Radar, Tranco), restrictions, full report history
   (growth over time).
5. **Reach:** a page per TLD and per company, price history charts, tracker for the 2026-round
   applications.
