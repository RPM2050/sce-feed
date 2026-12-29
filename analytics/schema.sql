-- RPM 2050 Digital Analytics – daily totals only (no visits, no people).
CREATE TABLE IF NOT EXISTS daily (
  day    TEXT NOT NULL,   -- YYYY-MM-DD, Montana time
  site   TEXT NOT NULL,   -- sce406 | rpm2050 | timber406 | trails | (future)
  metric TEXT NOT NULL,   -- views, page, source, device, country, us_state, visitors_*, standalone_*, event, event_item
  dim    TEXT NOT NULL DEFAULT '',  -- e.g. page path, source name, event name
  n      INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (day, site, metric, dim)
);
