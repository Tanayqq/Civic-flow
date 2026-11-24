-- Wards split into several pieces (e.g. by a road or rail line) need MultiPolygon. Existing single polygons convert losslessly.
ALTER TABLE "Ward" ALTER COLUMN "boundary" TYPE geometry(MultiPolygon, 4326) USING ST_Multi("boundary");
