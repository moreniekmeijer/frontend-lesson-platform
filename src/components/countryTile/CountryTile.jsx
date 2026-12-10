import {useState, useEffect} from 'react';
import styles from './CountryTile.module.css';

const dutchRegionNames =
    typeof Intl !== "undefined" && Intl.DisplayNames
        ? new Intl.DisplayNames(["nl"], { type: "region" })
        : null;

function getDutchCountryName(alpha2Code, fallbackName) {
    if (dutchRegionNames && alpha2Code) {
        try {
            return dutchRegionNames.of(alpha2Code) || fallbackName;
        } catch {
            return fallbackName;
        }
    }
    return fallbackName;
}

function CountryTile({countryName}) {
    const [countryData, setCountryData] = useState(null);

    useEffect(() => {
        const trimmedName = countryName ? String(countryName).trim() : "";
        if (!trimmedName) {
            setCountryData(null);
            return;
        }

        let isCancelled = false;
        setCountryData(null);

        const fetchCountryData = async () => {
            try {
                const response = await fetch(
                    `https://countries.dev/name/${encodeURIComponent(trimmedName)}?fields=name,flags,alpha2Code`
                );
                if (!response.ok) {
                    return;
                }

                const data = await response.json();
                if (!Array.isArray(data) || data.length === 0 || isCancelled) {
                    return;
                }

                const normalizedName = trimmedName.toLowerCase();
                const matchedCountry =
                    data.find(country => country.name?.toLowerCase() === normalizedName) ||
                    data[0];

                setCountryData(matchedCountry);
            } catch (error) {
                console.error("Er is een fout opgetreden bij het ophalen van de gegevens:", error);
            }
        };

        void fetchCountryData();

        return () => {
            isCancelled = true;
        };
    }, [countryName]);

    return (
        countryData ? (
            <div className={styles.countryTile}>
                <h4>{getDutchCountryName(countryData.alpha2Code, countryData.name)}</h4>
                {countryData.flags?.png && (
                    <span><img src={countryData.flags.png} alt={`Flag of ${countryData.name}`}/></span>
                )}
            </div>
        ) : (
            <h4>{countryName}</h4>
        )
    );
}

export default CountryTile;