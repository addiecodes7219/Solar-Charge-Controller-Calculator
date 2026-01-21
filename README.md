This application is an industrial-grade, scientific calculation suite built for Photovoltaic (PV) system design engineers, EPC (Engineering, Procurement, and Construction) firms, and solar consultants. Unlike basic online calculators, this tool utilizes high-precision power electronics formulas and thermal physics models to ensure system reliability and safety under extreme real-world conditions.

Built With
React.js: A modern, component-based frontend architecture.
Tailwind CSS: For a futuristic, responsive engineering UI.
Recharts: For live, interactive temperature-vs-voltage performance curves.
Lucide React: For industrial-standard iconography.

Core Engineering Features
1. Solar Charge Controller Engine
Physics-Based Modeling: Calculates temperature-corrected using site-specific minimum and maximum ambient temperatures.
MPPT & PWM Support: Toggle between Maximum Power Point Tracking efficiency or PWM voltage-clamping loss models.
Bifacial & Degradation: Account for bifacial rear-side gain and multi-year LID (Light Induced Degradation) factors.
Safety Margin Validation: Real-time checks against Controller Max Input $V_{oc}$ with IEC/NEC standard safety headroom alerts.

3. Advanced Load & Energy Module

High-Capacity Inventory: Support for up to 200 individual load entries.
AC/DC Separation: Logic-gated energy totals for AC and DC branches with dedicated efficiency loss models.
Peak Power Analysis: Identifies simultaneous loads to accurately suggest Inverter kVA sizing.
Multi-Voltage Support: Dynamic calculation switching for 12V, 24V, 36V, 48V, and 96V DC systems.

3. Professional Reporting
Design Robustness Score: A weighted algorithm (0–100) that evaluates system stability, cable drops, and thermal margins.
Commercial Sizing: Suggests the nearest appropriate commercial charge controller and battery capacity (Ah) based on Depth of Discharge (DoD) requirements.
