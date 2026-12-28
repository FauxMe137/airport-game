import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from 'csv-parse/sync';

import pool from '../config/database.js';

// Resolve the current script's directory.
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Path to the OurAirports CSV file.
const csvPath = path.join(__dirname, '../data/airports.csv');

// Airport types we want to import.
const eligibleTypes = [
    'small_airport',
    'medium_airport',
    'large_airport'
];

// Check whether an airport meets our import requirements.
const isEligibleAirport = (airport) => {
    const latitude = Number(airport.latitude_deg);
    const longitude = Number(airport.longitude_deg);
    const airportId = Number(airport.id);

    return (
        eligibleTypes.includes(airport.type) &&
        airport.scheduled_service === 'yes' &&

        // Required identifying information.
        Number.isSafeInteger(airportId) &&
        airportId > 0 &&
        airport.ident?.trim() &&
        airport.name?.trim() &&

        // Coordinates must be present and valid.
        airport.latitude_deg !== '' &&
        airport.longitude_deg !== '' &&
        Number.isFinite(latitude) &&
        Number.isFinite(longitude) &&
        latitude >= -90 &&
        latitude <= 90 &&
        longitude >= -180 &&
        longitude <= 180
    );
};

// Read and parse the CSV file.
const loadAirports = () => {
    const csvContent = fs.readFileSync(csvPath, 'utf8');

    const airports = parse(csvContent, {
        columns: true,
        skip_empty_lines: true,
        trim: true
    });

    return airports;
};

// Filter eligible airports and map CSV fields to our database columns.
const transformAirports = (airports) => {
    return airports
        .filter(isEligibleAirport)
        .map(airport => ({
            ourairports_id: Number(airport.id),
            ident: airport.ident,
            name: airport.name,
            type: airport.type,
            latitude: Number(airport.latitude_deg),
            longitude: Number(airport.longitude_deg),
            country: airport.iso_country || null,
            municipality: airport.municipality || null,
            iata_code: airport.iata_code || null,
            icao_code: airport.icao_code || null
        }));
};

// Insert airports into PostgreSQL in batches.
const insertAirports = async (airports) => {
    const batchSize = 500;
    let insertedCount = 0;

    for (let i = 0; i < airports.length; i += batchSize) {
        const batch = airports.slice(i, i + batchSize);

        const values = [];

        const placeholders = batch.map((airport, index) => {
            const offset = index * 10;

            values.push(
                airport.ourairports_id,
                airport.ident,
                airport.name,
                airport.type,
                airport.latitude,
                airport.longitude,
                airport.country,
                airport.municipality,
                airport.iata_code,
                airport.icao_code
            );

            return `(
                $${offset + 1},
                $${offset + 2},
                $${offset + 3},
                $${offset + 4},
                $${offset + 5},
                $${offset + 6},
                $${offset + 7},
                $${offset + 8},
                $${offset + 9},
                $${offset + 10}
            )`;
        });

        const query = `
            INSERT INTO airports (
                ourairports_id,
                ident,
                name,
                type,
                latitude,
                longitude,
                country,
                municipality,
                iata_code,
                icao_code
            )
            VALUES ${placeholders.join(', ')}
            ON CONFLICT DO NOTHING
            RETURNING id
        `;

        const result = await pool.query(query, values);

        insertedCount += result.rowCount;

        console.log(
            `Processed ${Math.min(i + batchSize, airports.length)} / ${airports.length}`
        );
    }

    return insertedCount;
};

// Main import process.
const main = async () => {
    try {
        console.log('Reading airport dataset...');

        const airports = loadAirports();

        console.log(`Total records in dataset: ${airports.length}`);

        const eligibleAirports = transformAirports(airports);

        console.log(`Eligible airports: ${eligibleAirports.length}`);

        console.log('Importing airports into database...');

        const insertedCount = await insertAirports(eligibleAirports);

        console.log('\nAirport import completed successfully.');
        console.log(`Eligible airports: ${eligibleAirports.length}`);
        console.log(`Successfully inserted: ${insertedCount}`);
        console.log(`Skipped (existing/conflicting records): ${eligibleAirports.length - insertedCount}`);

    } catch (error) {
        console.error('\nAirport import failed:', error.message);
        process.exitCode = 1;

    } finally {
        await pool.end();
    }
};

main();