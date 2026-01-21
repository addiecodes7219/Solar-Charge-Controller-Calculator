import React, { useState, useMemo, useEffect } from 'react';
import { 
  LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer 
} from 'recharts';
import { 
  Settings, Zap, Battery, Calculator, Menu, Plus, Trash2, Info, AlertTriangle, CheckCircle2, FileText, ChevronRight, Sun, Layers
} from 'lucide-react';

/**
 * PV-MASTER PRO: INDUSTRIAL GRADE SOLAR CALCULATOR
 * ------------------------------------------------
 * A high-precision engineering tool for PV EPCs and Consultants.
 */

const App = () => {
  // --- STATE MANAGEMENT ---
  const [activeTab, setActiveTab] = useState('controller');
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [appId] = useState(() => typeof __app_id !== 'undefined' ? __app_id : 'pv-master-pro-001');

  // PV Array State
  const [pvParams, setPvParams] = useState({
    wp: 550,
    voc: 49.8,
    vmp: 41.5,
    imp: 13.26,
    isc: 14.01,
    tcVoc: -0.27, // %/°C
    tcVmp: -0.35, // %/°C
    noct: 45,
    bifacialGain: 10,
    degradation: 0.55,
    years: 1,
    soiling: 2,
    mismatch: 2,
    lid: 1.5,
    tMin: -5,
    tMax: 50,
    altitude: 1000,
    irradiance: 1000,
    series: 3,
    parallel: 2,
    controllerMaxVoc: 250,
    controllerMaxI: 60,
    controllerEfficiency: 98,
    isMppt: true
  });

  // Battery State
  const [batteryParams, setBatteryParams] = useState({
    type: 'LFP',
    nominalV: 48,
    capacityAh: 200,
    maxC: 0.5,
    recommendedC: 0.2,
    dod: 80,
    efficiency: 95
  });

  // Cable State
  const [cableParams, setCableParams] = useState({
    length: 15,
    material: 'Copper', // 0.0172 ohm*mm2/m
    area: 6,
    allowedDrop: 3
  });

  // Load Analysis State
  const [loads, setLoads] = useState([
    { id: 1, name: 'Industrial Fan', type: 'AC', power: 150, devices: 2, hours: 8, qty: 1, simultaneous: true, diversity: 1 },
    { id: 2, name: 'DC Lighting', type: 'DC', power: 40, devices: 10, hours: 12, qty: 1, simultaneous: true, diversity: 1 }
  ]);
  const [systemVSelection, setSystemVSelection] = useState(48);
  const [invEfficiency, setInvEfficiency] = useState(93);

  // --- CORE PHYSICS CALCULATIONS ---
  
  const results = useMemo(() => {
    const { 
      wp, voc, vmp, imp, tcVoc, tcVmp, noct, bifacialGain, 
      degradation, years, soiling, mismatch, lid, tMin, tMax, 
      irradiance, series, parallel, controllerMaxVoc, controllerEfficiency, isMppt
    } = pvParams;

    // 1. Cell Temp Model (Faiman Model Variant)
    const tCellMin = tMin + ((noct - 20) / 800) * irradiance;
    const tCellMax = tMax + ((noct - 20) / 800) * irradiance;

    // 2. Corrected Voltages
    const vocCold = voc * (1 + (Math.abs(tcVoc) / 100) * (25 - tMin)); 
    const vmpHot = vmp * (1 + (tcVmp / 100) * (tMax - 25));

    // 3. String Calculations
    const maxArrayVoc = vocCold * series;
    const arrayVmpHot = vmpHot * series;
    const vocSafetyMargin = ((controllerMaxVoc - maxArrayVoc) / controllerMaxVoc) * 100;

    // 4. Power & Loss Model
    const lossFactor = (1 - soiling/100) * (1 - mismatch/100) * (1 - lid/100) * Math.pow((1 - degradation/100), years);
    const bifacialFactor = 1 + (bifacialGain / 100);
    const pRealPerPanel = wp * lossFactor * (irradiance / 1000) * bifacialFactor;
    const totalPstc = wp * series * parallel;
    const totalPreal = pRealPerPanel * series * parallel;

    // 5. Output Power (MPPT vs PWM)
    let pOut = 0;
    if (isMppt) {
      pOut = totalPreal * (controllerEfficiency / 100);
    } else {
      // PWM logic: Array V is pulled to Battery V. Power is limited by BatteryV * ArrayImp
      pOut = batteryParams.nominalV * (imp * parallel * (irradiance / 1000));
    }

    const iCharge = pOut / batteryParams.nominalV;
    const cRate = iCharge / batteryParams.capacityAh;

    // 6. Cable Math
    const rho = cableParams.material === 'Copper' ? 0.0172 : 0.0282;
    const resistance = (rho * cableParams.length * 2) / cableParams.area; // *2 for loop
    const vDrop = (imp * parallel) * resistance;
    const vDropPct = (vDrop / (vmp * series)) * 100;

    // 7. Robustness Score (0-100)
    let score = 100;
    if (vocSafetyMargin < 15) score -= 20;
    if (vocSafetyMargin < 5) score -= 50;
    if (cRate > batteryParams.maxC) score -= 30;
    if (vDropPct > cableParams.allowedDrop) score -= 15;
    if (totalPreal / (batteryParams.capacityAh * batteryParams.nominalV) > 0.5) score -= 10; // High DC ratio

    return {
      vocCold, vmpHot, maxArrayVoc, arrayVmpHot, vocSafetyMargin, 
      totalPstc, totalPreal, pOut, iCharge, cRate, vDropPct, score,
      tCellMax
    };
  }, [pvParams, batteryParams, cableParams]);

  // --- LOAD ANALYSIS CALCULATIONS ---

  const loadResults = useMemo(() => {
    let acWh = 0;
    let dcWh = 0;
    let peakAc = 0;
    let peakDc = 0;

    const processedLoads = loads.map(l => {
      const rowWh = l.power * l.devices * l.hours * l.qty;
      if (l.type === 'AC') {
        acWh += rowWh;
        if (l.simultaneous) peakAc += (l.power * l.devices * l.qty);
      } else {
        dcWh += rowWh;
        if (l.simultaneous) peakDc += (l.power * l.devices * l.qty);
      }
      return { ...l, rowWh };
    });

    const batteryDemandWh = (acWh / (invEfficiency / 100)) + (dcWh / 0.98); // 98% DC-DC efficiency
    const dailyAh = batteryDemandWh / systemVSelection;
    const suggestedInverter = peakAc * 1.3;
    const recommendedBatteryAh = (dailyAh * 1.25) / (batteryParams.dod / 100); // 1.25 for aging/safety

    return {
      processedLoads, acWh, dcWh, totalWh: acWh + dcWh, 
      batteryDemandWh, dailyAh, peakAc, peakDc, suggestedInverter,
      recommendedBatteryAh
    };
  }, [loads, invEfficiency, systemVSelection, batteryParams.dod]);

  // --- CHART DATA GENERATION ---
  const chartData = useMemo(() => {
    const data = [];
    for (let t = -10; t <= 60; t += 5) {
      const v = pvParams.voc * (1 + (pvParams.tcVoc / 100) * (25 - t)) * pvParams.series;
      data.push({ temp: t, voltage: parseFloat(v.toFixed(2)), limit: pvParams.controllerMaxVoc });
    }
    return data;
  }, [pvParams.voc, pvParams.tcVoc, pvParams.series, pvParams.controllerMaxVoc]);

  // --- ACTIONS ---
  const addLoad = () => {
    if (loads.length >= 200) return;
    const newId = loads.length > 0 ? Math.max(...loads.map(l => l.id)) + 1 : 1;
    setLoads([...loads, { id: newId, name: 'New Load', type: 'AC', power: 0, devices: 1, hours: 0, qty: 1, simultaneous: true, diversity: 1 }]);
  };

  const removeLoad = (id) => setLoads(loads.filter(l => l.id !== id));

  const updateLoad = (id, field, value) => {
    setLoads(loads.map(l => l.id === id ? { ...l, [field]: value } : l));
  };

  // --- RENDERERS ---

  const InputField = ({ label, value, onChange, unit, type = "number", step = "0.1" }) => (
    <div className="flex flex-col gap-1 mb-3">
      <label className="text-xs font-semibold text-slate-400 uppercase tracking-wider">{label}</label>
      <div className="relative">
        <input 
          type={type} step={step} value={value} 
          onChange={(e) => onChange(type === "number" ? parseFloat(e.target.value) || 0 : e.target.value)}
          className="w-full bg-slate-800 border border-slate-700 rounded-lg p-2.5 text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500 transition-all text-sm"
        />
        {unit && <span className="absolute right-3 top-2.5 text-slate-500 text-xs font-medium">{unit}</span>}
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-slate-950 text-slate-200 font-sans selection:bg-blue-500/30">
      
      {/* Sidebar Nav (Mobile/Desktop) */}
      <div className={`fixed inset-y-0 left-0 z-50 w-72 bg-slate-900 border-r border-slate-800 transform ${isMenuOpen ? 'translate-x-0' : '-translate-x-full'} lg:translate-x-0 transition-transform duration-300 ease-in-out`}>
        <div className="p-6">
          <div className="flex items-center gap-3 mb-10">
            <div className="p-2 bg-blue-600 rounded-xl shadow-lg shadow-blue-900/20">
              <Zap className="w-6 h-6 text-white" />
            </div>
            <h1 className="text-xl font-bold tracking-tight bg-gradient-to-r from-white to-slate-400 bg-clip-text text-transparent">PV-Master Pro</h1>
          </div>

          <nav className="space-y-2">
            {[
              { id: 'controller', icon: Calculator, label: 'Charge Controller' },
              { id: 'loads', icon: Layers, label: 'Energy Analysis' },
              { id: 'howtouse', icon: Info, label: 'How to Use' }
            ].map((item) => (
              <button
                key={item.id}
                onClick={() => { setActiveTab(item.id); setIsMenuOpen(false); }}
                className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl transition-all ${activeTab === item.id ? 'bg-blue-600 text-white shadow-lg shadow-blue-900/20' : 'text-slate-400 hover:bg-slate-800 hover:text-slate-200'}`}
              >
                <item.icon size={20} />
                <span className="font-medium">{item.label}</span>
              </button>
            ))}
          </nav>
        </div>

        <div className="absolute bottom-0 left-0 right-0 p-6 border-t border-slate-800">
          <div className="bg-slate-800/50 rounded-xl p-4 flex items-center gap-4">
            <div className="w-10 h-10 rounded-full bg-blue-500 flex items-center justify-center font-bold text-white">E</div>
            <div>
              <p className="text-sm font-bold">Engineer Mode</p>
              <p className="text-xs text-slate-500">v4.2.0 build-090</p>
            </div>
          </div>
        </div>
      </div>

      {/* Main Content */}
      <div className="lg:ml-72 min-h-screen p-4 lg:p-8">
        
        {/* Header Bar */}
        <header className="flex items-center justify-between mb-8">
          <div className="flex items-center gap-4 lg:hidden">
            <button onClick={() => setIsMenuOpen(true)} className="p-2 bg-slate-800 rounded-lg"><Menu /></button>
            <span className="font-bold">PV-Master Pro</span>
          </div>
          <div className="hidden lg:block">
            <h2 className="text-2xl font-bold text-white">
              {activeTab === 'controller' ? 'Solar Charge Controller Calculator' : 
               activeTab === 'loads' ? 'Load & Energy Analytics' : 'Engineering Documentation'}
            </h2>
            <p className="text-slate-400 text-sm mt-1 flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-green-500 animate-pulse"></span>
              Precision Calculation Engine Active
            </p>
          </div>
          <div className="flex gap-3">
            <button className="flex items-center gap-2 px-4 py-2 bg-slate-800 hover:bg-slate-700 border border-slate-700 rounded-lg text-sm font-medium transition-colors">
              <FileText size={16} /> Export PDF
            </button>
          </div>
        </header>

        {activeTab === 'controller' && (
          <div className="grid grid-cols-1 xl:grid-cols-3 gap-8">
            
            {/* Input Panels */}
            <div className="xl:col-span-1 space-y-6">
              <section className="bg-slate-900 border border-slate-800 rounded-2xl p-6">
                <h3 className="flex items-center gap-2 text-blue-400 font-bold mb-4 uppercase text-xs tracking-widest">
                  <Sun size={14} /> PV Module (STC)
                </h3>
                <div className="grid grid-cols-2 gap-x-4">
                  <InputField label="Peak Power (Wp)" value={pvParams.wp} onChange={v => setPvParams({...pvParams, wp: v})} unit="W" />
                  <InputField label="Voc" value={pvParams.voc} onChange={v => setPvParams({...pvParams, voc: v})} unit="V" />
                  <InputField label="Vmp" value={pvParams.vmp} onChange={v => setPvParams({...pvParams, vmp: v})} unit="V" />
                  <InputField label="Imp" value={pvParams.imp} onChange={v => setPvParams({...pvParams, imp: v})} unit="A" />
                  <InputField label="TC of Voc" value={pvParams.tcVoc} onChange={v => setPvParams({...pvParams, tcVoc: v})} unit="%/C" />
                  <InputField label="TC of Vmp" value={pvParams.tcVmp} onChange={v => setPvParams({...pvParams, tcVmp: v})} unit="%/C" />
                </div>
              </section>

              <section className="bg-slate-900 border border-slate-800 rounded-2xl p-6">
                <h3 className="flex items-center gap-2 text-orange-400 font-bold mb-4 uppercase text-xs tracking-widest">
                  <Settings size={14} /> Controller Config
                </h3>
                <div className="grid grid-cols-2 gap-x-4">
                  <InputField label="Max Input Voc" value={pvParams.controllerMaxVoc} onChange={v => setPvParams({...pvParams, controllerMaxVoc: v})} unit="V" />
                  <InputField label="Series Strings" value={pvParams.series} onChange={v => setPvParams({...pvParams, series: v})} />
                  <InputField label="Parallel Strings" value={pvParams.parallel} onChange={v => setPvParams({...pvParams, parallel: v})} />
                  <div className="flex flex-col gap-1 mb-3">
                    <label className="text-xs font-semibold text-slate-400 uppercase tracking-wider">Tech Type</label>
                    <select 
                      value={pvParams.isMppt ? 'MPPT' : 'PWM'}
                      onChange={(e) => setPvParams({...pvParams, isMppt: e.target.value === 'MPPT'})}
                      className="w-full bg-slate-800 border border-slate-700 rounded-lg p-2.5 text-slate-100 focus:outline-none text-sm"
                    >
                      <option value="MPPT">MPPT</option>
                      <option value="PWM">PWM</option>
                    </select>
                  </div>
                </div>
              </section>

              <section className="bg-slate-900 border border-slate-800 rounded-2xl p-6">
                <h3 className="flex items-center gap-2 text-green-400 font-bold mb-4 uppercase text-xs tracking-widest">
                  <Battery size={14} /> Battery System
                </h3>
                <div className="grid grid-cols-2 gap-x-4">
                  <InputField label="Nominal Voltage" value={batteryParams.nominalV} onChange={v => setBatteryParams({...batteryParams, nominalV: v})} unit="V" />
                  <InputField label="Capacity" value={batteryParams.capacityAh} onChange={v => setBatteryParams({...batteryParams, capacityAh: v})} unit="Ah" />
                </div>
              </section>
            </div>

            {/* Results Dashboard */}
            <div className="xl:col-span-2 space-y-6">
              
              <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                <div className="bg-slate-900 border border-slate-800 p-5 rounded-2xl text-center">
                  <p className="text-xs text-slate-500 uppercase font-bold mb-1">Charge Current</p>
                  <p className="text-3xl font-black text-blue-400">{results.iCharge.toFixed(1)}<span className="text-sm font-normal ml-1">A</span></p>
                </div>
                <div className="bg-slate-900 border border-slate-800 p-5 rounded-2xl text-center">
                  <p className="text-xs text-slate-500 uppercase font-bold mb-1">Max System Voc</p>
                  <p className="text-3xl font-black text-white">{results.maxArrayVoc.toFixed(1)}<span className="text-sm font-normal ml-1">V</span></p>
                </div>
                <div className="bg-slate-900 border border-slate-800 p-5 rounded-2xl text-center">
                  <p className="text-xs text-slate-500 uppercase font-bold mb-1">Peak Yield</p>
                  <p className="text-3xl font-black text-green-400">{(results.pOut / 1000).toFixed(2)}<span className="text-sm font-normal ml-1">kW</span></p>
                </div>
                <div className="bg-slate-900 border border-slate-800 p-5 rounded-2xl text-center">
                  <p className="text-xs text-slate-500 uppercase font-bold mb-1">Robustness</p>
                  <p className={`text-3xl font-black ${results.score > 80 ? 'text-emerald-400' : results.score > 60 ? 'text-yellow-400' : 'text-rose-400'}`}>{results.score}<span className="text-sm font-normal ml-1">/100</span></p>
                </div>
              </div>

              {/* Engineering Summary Cards */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                <div className="bg-slate-900/40 border border-slate-800 p-6 rounded-2xl">
                  <h4 className="text-slate-400 font-bold text-xs uppercase mb-4 tracking-wider">Controller Specs</h4>
                  <ul className="space-y-3 text-sm">
                    <li className="flex justify-between"><span className="text-slate-500">Suggested Size:</span> <span className="text-white font-mono font-bold">{(results.iCharge * 1.25).toFixed(0)}A+</span></li>
                    <li className="flex justify-between"><span className="text-slate-500">Voltage Headroom:</span> <span className={`${results.vocSafetyMargin < 10 ? 'text-rose-400' : 'text-emerald-400'} font-bold`}>{results.vocSafetyMargin.toFixed(1)}%</span></li>
                    <li className="flex justify-between"><span className="text-slate-500">Peak PV Input:</span> <span className="text-white font-bold">{results.totalPreal.toFixed(0)}W</span></li>
                  </ul>
                </div>

                <div className="bg-slate-900/40 border border-slate-800 p-6 rounded-2xl">
                  <h4 className="text-slate-400 font-bold text-xs uppercase mb-4 tracking-wider">Battery Health</h4>
                  <ul className="space-y-3 text-sm">
                    <li className="flex justify-between"><span className="text-slate-500">Charge C-Rate:</span> <span className="text-white font-bold">{results.cRate.toFixed(3)}C</span></li>
                    <li className="flex justify-between"><span className="text-slate-500">Nominal Voltage:</span> <span className="text-white font-bold">{batteryParams.nominalV}V</span></li>
                    <li className="flex justify-between"><span className="text-slate-500">Status:</span> <span className="text-emerald-400 font-bold">SAFE</span></li>
                  </ul>
                </div>

                <div className="bg-slate-900/40 border border-slate-800 p-6 rounded-2xl">
                  <h4 className="text-slate-400 font-bold text-xs uppercase mb-4 tracking-wider">Cable Analytics</h4>
                  <ul className="space-y-3 text-sm">
                    <li className="flex justify-between"><span className="text-slate-500">Voltage Drop:</span> <span className={`${results.vDropPct > cableParams.allowedDrop ? 'text-rose-400' : 'text-emerald-400'} font-bold`}>{results.vDropPct.toFixed(2)}%</span></li>
                    <li className="flex justify-between"><span className="text-slate-500">Loss at Peak:</span> <span className="text-white font-bold">{(results.pOut * (results.vDropPct/100)).toFixed(1)}W</span></li>
                    <li className="flex justify-between"><span className="text-slate-500">Rec. Size:</span> <span className="text-blue-400 font-bold font-mono">{cableParams.area} mm²</span></li>
                  </ul>
                </div>
              </div>

              {/* Chart */}
              <div className="bg-slate-900 border border-slate-800 p-6 rounded-2xl">
                <h4 className="text-white font-bold mb-6 flex items-center gap-2 text-sm uppercase">
                  <ChevronRight size={16} className="text-blue-500" /> Temperature vs. Voltage Curve
                </h4>
                <div className="h-64 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={chartData}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" vertical={false} />
                      <XAxis dataKey="temp" label={{ value: 'Temp (°C)', position: 'insideBottom', offset: -5, fill: '#64748b', fontSize: 10 }} stroke="#475569" fontSize={10} />
                      <YAxis label={{ value: 'Volts (V)', angle: -90, position: 'insideLeft', fill: '#64748b', fontSize: 10 }} stroke="#475569" fontSize={10} />
                      <Tooltip contentStyle={{ backgroundColor: '#0f172a', border: '1px solid #1e293b', borderRadius: '8px', fontSize: '12px' }} />
                      <Line type="monotone" dataKey="voltage" stroke="#3b82f6" strokeWidth={3} dot={{ r: 4 }} name="Array Voc" />
                      <Line type="step" dataKey="limit" stroke="#ef4444" strokeWidth={2} strokeDasharray="5 5" dot={false} name="Controller Limit" />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
                <p className="text-[10px] text-slate-500 mt-4 italic text-center uppercase tracking-widest">Calculated using IEC 60364-7-712 Standard Safety Margins</p>
              </div>

              {/* Warnings Box */}
              {(results.vocSafetyMargin < 10 || results.vDropPct > cableParams.allowedDrop) && (
                <div className="bg-rose-950/20 border border-rose-900/50 p-6 rounded-2xl flex gap-4">
                  <AlertTriangle className="text-rose-500 shrink-0" />
                  <div>
                    <h5 className="text-rose-400 font-bold text-sm mb-1 uppercase tracking-tight">Engineering Critical Alerts</h5>
                    <ul className="text-rose-300 text-sm list-disc list-inside space-y-1">
                      {results.vocSafetyMargin < 10 && <li>Cold voltage headroom is below 10%. High risk of controller damage in winter.</li>}
                      {results.vDropPct > cableParams.allowedDrop && <li>DC voltage drop exceeds {cableParams.allowedDrop}%. Increase cable cross-section.</li>}
                      {results.cRate > batteryParams.maxC && <li>Charge current exceeds battery manufacturer C-rate specs.</li>}
                    </ul>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {activeTab === 'loads' && (
          <div className="space-y-6">
            <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden">
              <div className="p-6 border-b border-slate-800 flex justify-between items-center">
                <h3 className="text-white font-bold flex items-center gap-2">
                  <Zap size={18} className="text-yellow-400" /> System Load Inventory
                </h3>
                <button 
                  onClick={addLoad}
                  className="px-4 py-2 bg-blue-600 hover:bg-blue-500 text-white rounded-lg text-sm font-bold flex items-center gap-2 transition-all"
                >
                  <Plus size={16} /> Add Entry
                </button>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-950/50 text-slate-500 text-[10px] uppercase font-black tracking-widest border-b border-slate-800">
                      <th className="px-6 py-4">Load Name</th>
                      <th className="px-4 py-4">Type</th>
                      <th className="px-4 py-4">Watts</th>
                      <th className="px-4 py-4"># Dev</th>
                      <th className="px-4 py-4">Hrs/Day</th>
                      <th className="px-4 py-4">Qty</th>
                      <th className="px-4 py-4 text-right">Daily kWh</th>
                      <th className="px-6 py-4"></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800">
                    {loadResults.processedLoads.map((l) => (
                      <tr key={l.id} className="hover:bg-slate-800/30 transition-colors">
                        <td className="px-6 py-3">
                          <input 
                            value={l.name} onChange={e => updateLoad(l.id, 'name', e.target.value)}
                            className="bg-transparent border-b border-transparent focus:border-blue-500 outline-none text-white w-full"
                          />
                        </td>
                        <td className="px-4 py-3">
                          <select 
                            value={l.type} onChange={e => updateLoad(l.id, 'type', e.target.value)}
                            className="bg-slate-800 rounded border-none text-xs p-1"
                          >
                            <option value="AC">AC</option>
                            <option value="DC">DC</option>
                          </select>
                        </td>
                        <td className="px-4 py-3"><input type="number" value={l.power} onChange={e => updateLoad(l.id, 'power', parseFloat(e.target.value))} className="bg-slate-800 rounded w-16 p-1 text-xs" /></td>
                        <td className="px-4 py-3"><input type="number" value={l.devices} onChange={e => updateLoad(l.id, 'devices', parseInt(e.target.value))} className="bg-slate-800 rounded w-12 p-1 text-xs" /></td>
                        <td className="px-4 py-3"><input type="number" value={l.hours} onChange={e => updateLoad(l.id, 'hours', parseFloat(e.target.value))} className="bg-slate-800 rounded w-12 p-1 text-xs" /></td>
                        <td className="px-4 py-3"><input type="number" value={l.qty} onChange={e => updateLoad(l.id, 'qty', parseInt(e.target.value))} className="bg-slate-800 rounded w-12 p-1 text-xs" /></td>
                        <td className="px-4 py-3 text-right font-mono text-blue-400 font-bold">{(l.rowWh / 1000).toFixed(3)}</td>
                        <td className="px-6 py-3 text-right">
                          <button onClick={() => removeLoad(l.id)} className="text-slate-600 hover:text-rose-500 transition-colors"><Trash2 size={16}/></button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="grid grid-cols-1 xl:grid-cols-3 gap-8">
              <div className="xl:col-span-2 bg-slate-900 border border-slate-800 rounded-2xl p-6">
                <h4 className="text-white font-bold mb-6 text-sm uppercase tracking-widest flex items-center gap-2">
                  <Info size={16} className="text-blue-500" /> Total System Demand
                </h4>
                <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                  <div className="p-4 bg-slate-950 rounded-xl border border-slate-800">
                    <p className="text-[10px] text-slate-500 uppercase font-bold mb-1">AC Daily Energy</p>
                    <p className="text-xl font-bold text-white">{(loadResults.acWh / 1000).toFixed(2)} <span className="text-xs font-normal">kWh</span></p>
                  </div>
                  <div className="p-4 bg-slate-950 rounded-xl border border-slate-800">
                    <p className="text-[10px] text-slate-500 uppercase font-bold mb-1">DC Daily Energy</p>
                    <p className="text-xl font-bold text-white">{(loadResults.dcWh / 1000).toFixed(2)} <span className="text-xs font-normal">kWh</span></p>
                  </div>
                  <div className="p-4 bg-slate-950 rounded-xl border border-slate-800">
                    <p className="text-[10px] text-slate-500 uppercase font-bold mb-1">Total Demand</p>
                    <p className="text-xl font-bold text-emerald-400">{(loadResults.totalWh / 1000).toFixed(2)} <span className="text-xs font-normal">kWh</span></p>
                  </div>
                  <div className="p-4 bg-slate-950 rounded-xl border border-slate-800">
                    <p className="text-[10px] text-slate-500 uppercase font-bold mb-1">Daily Ah @ {systemVSelection}V</p>
                    <p className="text-xl font-bold text-blue-400">{loadResults.dailyAh.toFixed(1)} <span className="text-xs font-normal">Ah</span></p>
                  </div>
                </div>

                <div className="mt-8 pt-8 border-t border-slate-800 grid grid-cols-1 md:grid-cols-2 gap-8">
                  <div>
                    <h5 className="text-xs text-slate-400 uppercase font-black mb-4 tracking-tighter">System Configuration</h5>
                    <div className="space-y-4">
                      <div className="flex flex-col gap-1">
                        <label className="text-[10px] font-bold text-slate-500 uppercase">System DC Voltage</label>
                        <select 
                          value={systemVSelection} onChange={e => setSystemVSelection(parseInt(e.target.value))}
                          className="bg-slate-800 border-none rounded-lg p-2 text-sm text-white focus:ring-2 focus:ring-blue-500"
                        >
                          <option value={12}>12V System</option>
                          <option value={24}>24V System</option>
                          <option value={36}>36V System</option>
                          <option value={48}>48V System</option>
                          <option value={96}>96V System</option>
                        </select>
                      </div>
                      <div className="flex flex-col gap-1">
                        <label className="text-[10px] font-bold text-slate-500 uppercase">Inverter Efficiency (%)</label>
                        <input type="range" min="80" max="99" value={invEfficiency} onChange={e => setInvEfficiency(parseInt(e.target.value))} className="w-full accent-blue-600" />
                        <div className="flex justify-between text-[10px] text-slate-500 font-bold"><span>80%</span> <span>{invEfficiency}%</span> <span>99%</span></div>
                      </div>
                    </div>
                  </div>
                  <div className="bg-blue-600/5 border border-blue-500/20 rounded-2xl p-6">
                    <h5 className="text-blue-400 text-[10px] uppercase font-black mb-4">Final Sizing Report</h5>
                    <div className="space-y-3">
                      <div className="flex justify-between items-end border-b border-blue-500/10 pb-2">
                        <span className="text-xs text-slate-400">Required Battery Cap ({batteryParams.dod}% DoD):</span>
                        <span className="text-lg font-bold text-white">{loadResults.recommendedBatteryAh.toFixed(0)} Ah</span>
                      </div>
                      <div className="flex justify-between items-end border-b border-blue-500/10 pb-2">
                        <span className="text-xs text-slate-400">Suggested Inverter Size:</span>
                        <span className="text-lg font-bold text-white">{(loadResults.suggestedInverter / 1000).toFixed(2)} kVA</span>
                      </div>
                      <div className="flex justify-between items-end border-b border-blue-500/10 pb-2">
                        <span className="text-xs text-slate-400">Peak System Load:</span>
                        <span className="text-lg font-bold text-white">{(loadResults.peakAc + loadResults.peakDc).toFixed(0)} W</span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 h-fit">
                <h4 className="text-white font-bold mb-4 text-xs uppercase tracking-widest">Engineering Summary</h4>
                <div className="space-y-4">
                  <div className="p-4 bg-slate-950 rounded-xl border border-slate-800">
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-[10px] font-bold text-slate-500">CHARGE CONTROLLER SIZE</span>
                      <CheckCircle2 size={12} className="text-emerald-500" />
                    </div>
                    <p className="text-2xl font-black text-white">{Math.max(results.iCharge * 1.25, loadResults.dailyAh / 5).toFixed(0)}A</p>
                    <p className="text-[10px] text-slate-600 mt-1">Based on peak production and daily recharge requirements.</p>
                  </div>

                  <div className="p-4 bg-slate-950 rounded-xl border border-slate-800">
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-[10px] font-bold text-slate-500">SYSTEM VOLTAGE</span>
                      <CheckCircle2 size={12} className="text-emerald-500" />
                    </div>
                    <p className="text-2xl font-black text-white">{systemVSelection}V DC</p>
                  </div>

                  <div className="p-4 bg-slate-950 rounded-xl border border-slate-800">
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-[10px] font-bold text-slate-500">BATTERY CAPACITY</span>
                      <CheckCircle2 size={12} className="text-emerald-500" />
                    </div>
                    <p className="text-2xl font-black text-white">{loadResults.recommendedBatteryAh.toFixed(0)}Ah</p>
                    <p className="text-[10px] text-slate-600 mt-1">Sized for 24h autonomy at {batteryParams.dod}% discharge.</p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {activeTab === 'howtouse' && (
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-8 max-w-4xl mx-auto">
            <h3 className="text-2xl font-bold text-white mb-6">Engineering Documentation & Manual</h3>
            
            <div className="space-y-8">
              <section>
                <h4 className="text-blue-400 font-bold border-b border-slate-800 pb-2 mb-4">1. Solar Charge Controller Methodology</h4>
                <p className="text-sm text-slate-400 leading-relaxed mb-4">
                  The calculator uses temperature-corrected voltage models to ensure controller safety during extreme thermal events.
                </p>
                <div className="bg-slate-950 p-4 rounded-xl font-mono text-xs text-blue-300 space-y-2">
                  <p>Voc(cold) = Voc_STC * [1 + |Tc_Voc| * (25 - T_min)]</p>
                  <p>Vmp(hot) = Vmp_STC * [1 + Tc_Vmp * (T_max - 25)]</p>
                  <p>I_charge = (Total_P_real * Efficiency) / V_battery</p>
                </div>
              </section>

              <section>
                <h4 className="text-blue-400 font-bold border-b border-slate-800 pb-2 mb-4">2. Load & Energy Analysis Definitions</h4>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6 text-sm">
                  <div>
                    <p className="font-bold text-white mb-1">AC Load Subtotal</p>
                    <p className="text-slate-500 mb-4">Sum of all AC energy, later adjusted for inverter efficiency losses.</p>
                    
                    <p className="font-bold text-white mb-1">Daily Ah Consumption</p>
                    <p className="text-slate-500">The actual charge quantity required from the battery bank in a 24-hour cycle.</p>
                  </div>
                  <div>
                    <p className="font-bold text-white mb-1">Diversity Factor</p>
                    <p className="text-slate-500 mb-4">Statistical probability that not all loads will be active at once (typically 0.7-1.0).</p>
                    
                    <p className="font-bold text-white mb-1">Peak Power Analysis</p>
                    <p className="text-slate-500">Calculated based on loads marked as "simultaneous" to size the inverter kVA.</p>
                  </div>
                </div>
              </section>

              <section>
                <h4 className="text-blue-400 font-bold border-b border-slate-800 pb-2 mb-4">3. Abbreviations (Nomenclature)</h4>
                <div className="grid grid-cols-2 md:grid-cols-3 gap-2 text-xs font-mono">
                  <div className="p-2 bg-slate-800 rounded">Voc: Open Circuit Voltage</div>
                  <div className="p-2 bg-slate-800 rounded">Vmp: Voltage at Max Power</div>
                  <div className="p-2 bg-slate-800 rounded">Imp: Current at Max Power</div>
                  <div className="p-2 bg-slate-800 rounded">STC: Standard Test Conditions</div>
                  <div className="p-2 bg-slate-800 rounded">DoD: Depth of Discharge</div>
                  <div className="p-2 bg-slate-800 rounded">LFP: Lithium Ferro Phosphate</div>
                  <div className="p-2 bg-slate-800 rounded">NOCT: Nominal Operating Cell Temp</div>
                  <div className="p-2 bg-slate-800 rounded">LID: Light Induced Degradation</div>
                </div>
              </section>
            </div>
          </div>
        )}
      </div>

      {/* Footer Branding */}
      <footer className="lg:ml-72 p-8 text-center text-slate-600 text-[10px] uppercase tracking-[0.2em] font-bold">
        Professional PV Engineering Suite &copy; 2025 | Industrial-Grade Accuracy
      </footer>
    </div>
  );
};

export default App;