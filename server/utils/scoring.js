const SCORING_TIERS = [
    { maxDistance: 50, points: 20 },
    { maxDistance: 150, points: 15 },
    { maxDistance: 500, points: 10 },
    { maxDistance: 1250, points: 5 }
];

export const calculateScore = (distanceKm) => {
    const tier = SCORING_TIERS.find(
        (tier) => distanceKm <= tier.maxDistance
    );

    return tier ? tier.points : 0;
};