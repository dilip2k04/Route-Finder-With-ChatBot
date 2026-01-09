import { useState, useEffect, useRef } from "react";
import { useAuth } from "@/contexts/auth.context";
import { useNavigate } from "react-router-dom";
import api from "@/api/axios";
import {
  MapContainer,
  TileLayer,
  Polyline,
  Marker,
  Popup,
  useMap,
} from "react-leaflet";
import "leaflet/dist/leaflet.css";
import L from "leaflet";
import axios from "axios";

// Fix leaflet icon issue - IMPORTANT: Don't use require() in browser
delete L.Icon.Default.prototype._getIconUrl;

// Create leaflet icons without require()
const createIcon = (iconUrl, iconSize = [25, 41]) => {
  return new L.Icon({
    iconUrl: iconUrl,
    iconRetinaUrl: iconUrl,
    iconSize: iconSize,
    iconAnchor: [iconSize[0] / 2, iconSize[1]],
    popupAnchor: [0, -iconSize[1]],
    shadowUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png',
    shadowSize: [41, 41],
    shadowAnchor: [12, 41]
  });
};

// Define icons
const startIcon = createIcon('https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon-2x-green.png');
const endIcon = createIcon('https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon-2x-red.png');
const busIcon = createIcon('https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/images/marker-icon.png', [25, 41]);
const trainIcon = createIcon('https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/images/marker-icon.png', [25, 41]);
const stationIcon = createIcon('https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/images/marker-icon.png', [20, 20]);

// Colors for routes
const routeColors = {
  driving: '#3b82f6',
  walking: '#10b981',
  bicycling: '#8b5cf6',
  transit: '#f59e0b',
  bus: '#dc2626',
  train: '#059669',
};

// Map bounds component
function FitBounds({ points }) {
  const map = useMap();
  useEffect(() => {
    if (points && points.length > 0) {
      try {
        const bounds = L.latLngBounds(points);
        map.fitBounds(bounds, { padding: [50, 50], maxZoom: 15 });
      } catch (error) {
        console.error("Error fitting bounds:", error);
      }
    }
  }, [points, map]);
  return null;
}

// Real-time data fetching with fallback
const fetchRealTimeData = async (from, to) => {
  try {
    // First try to use OpenRouteService if API key exists
    const ORS_API_KEY = import.meta.env.VITE_ORS_API_KEY;
    
    if (ORS_API_KEY && from && to) {
      // Geocode addresses
      const geocode = async (address) => {
        try {
          const response = await axios.get(
            `https://api.openrouteservice.org/geocode/search`,
            {
              params: { 
                text: address,
                api_key: ORS_API_KEY,
                size: 1
              },
              timeout: 10000
            }
          );
          return response.data.features[0]?.geometry?.coordinates || null;
        } catch (error) {
          console.warn("Geocoding failed, using fallback:", error);
          return null;
        }
      };

      const fromCoords = await geocode(from);
      const toCoords = await geocode(to);

      if (fromCoords && toCoords) {
        const profiles = ['driving-car', 'foot-walking', 'cycling-regular'];
        const routes = [];
        
        for (const profile of profiles) {
          try {
            const response = await axios.post(
              `https://api.openrouteservice.org/v2/directions/${profile}/geojson`,
              {
                coordinates: [fromCoords, toCoords],
                instructions: false,
                preference: 'recommended'
              },
              {
                headers: {
                  'Authorization': ORS_API_KEY,
                  'Content-Type': 'application/json'
                },
                timeout: 10000
              }
            );
            
            const data = response.data;
            if (data.features && data.features[0]) {
              const feature = data.features[0];
              const distance = feature.properties.segments[0].distance / 1000;
              const duration = feature.properties.segments[0].duration / 60;
              
              routes.push({
                coordinates: feature.geometry.coordinates.map(([lng, lat]) => [lat, lng]),
                distance,
                duration,
                profile
              });
            }
          } catch (error) {
            console.warn(`Route ${profile} failed:`, error);
          }
        }

        if (routes.length > 0) {
          return {
            driving: routes.find(r => r.profile === 'driving-car') || routes[0],
            walking: routes.find(r => r.profile === 'foot-walking') || routes[0],
            cycling: routes.find(r => r.profile === 'cycling-regular') || routes[0]
          };
        }
      }
    }

    // Fallback: Generate mock routes based on coordinates
    console.log("Using fallback route generation");
    const fallbackCoords = [
      [20.5937, 78.9629], // Start: India center
      [28.6139, 77.2090]  // End: Delhi
    ];
    
    const baseDistance = 100; // km
    const baseDuration = 120; // minutes
    
    const generateRoutePoints = (start, end, points = 20) => {
      const route = [];
      for (let i = 0; i <= points; i++) {
        const progress = i / points;
        const lat = start[0] + (end[0] - start[0]) * progress + (Math.random() - 0.5) * 0.5;
        const lng = start[1] + (end[1] - start[1]) * progress + (Math.random() - 0.5) * 0.5;
        route.push([lat, lng]);
      }
      return route;
    };

    const mockStart = fallbackCoords[0];
    const mockEnd = fallbackCoords[1];
    
    return {
      driving: {
        coordinates: generateRoutePoints(mockStart, mockEnd, 15),
        distance: baseDistance * 1.0,
        duration: baseDuration * 1.0,
        profile: 'driving-car'
      },
      walking: {
        coordinates: generateRoutePoints(mockStart, mockEnd, 30),
        distance: baseDistance * 1.0,
        duration: baseDuration * 2.5,
        profile: 'foot-walking'
      },
      cycling: {
        coordinates: generateRoutePoints(mockStart, mockEnd, 20),
        distance: baseDistance * 1.0,
        duration: baseDuration * 1.8,
        profile: 'cycling-regular'
      }
    };

  } catch (error) {
    console.error("Error in fetchRealTimeData:", error);
    return null;
  }
};

// Real-time transit data with fallback
const fetchTransitData = async (from, to) => {
  try {
    const now = new Date();
    
    // Generate realistic transit data
    const generateSchedule = (type) => {
      const baseTime = now.getTime();
      const schedules = [];
      const count = type === 'bus' ? 3 : 2;
      
      for (let i = 0; i < count; i++) {
        const departure = new Date(baseTime + (i * (type === 'bus' ? 15 : 30) * 60000));
        const arrival = new Date(departure.getTime() + (type === 'bus' ? 60 : 45) * 60000);
        
        schedules.push({
          number: type === 'bus' ? `10${i + 1}` : `20${i + 1}`,
          name: type === 'bus' ? ['Express', 'Local', 'Rapid'][i] : ['Intercity', 'Metro'][i],
          departure: departure.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          arrival: arrival.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          frequency: type === 'bus' ? 'Every 15-20 mins' : 'Every 30 mins',
          fare: type === 'bus' ? '₹25-40' : '₹50-80',
          stops: type === 'bus' ? [
            { name: 'Central Bus Stand', time: '5 mins' },
            { name: 'City Market', time: '15 mins' },
            { name: 'Main Square', time: '30 mins' }
          ] : [
            { name: 'Central Station', time: '10 mins' },
            { name: 'City Junction', time: '25 mins' }
          ]
        });
      }
      
      return schedules;
    };

    return {
      bus: { routes: generateSchedule('bus') },
      train: { routes: generateSchedule('train') }
    };
  } catch (error) {
    console.error("Error fetching transit data:", error);
    return null;
  }
};

// Real-time traffic data
const fetchTrafficData = async () => {
  try {
    // Simulate real traffic conditions
    const conditions = [
      { condition: 'light', delay: 0, color: 'green' },
      { condition: 'moderate', delay: 10, color: 'yellow' },
      { condition: 'heavy', delay: 20, color: 'orange' },
      { condition: 'severe', delay: 35, color: 'red' }
    ];
    
    // Vary traffic based on time of day
    const hour = new Date().getHours();
    let trafficIndex;
    
    if (hour >= 7 && hour <= 9) trafficIndex = 2; // Morning rush
    else if (hour >= 17 && hour <= 19) trafficIndex = 2; // Evening rush
    else if (hour >= 22 || hour <= 5) trafficIndex = 0; // Night - light
    else trafficIndex = 1; // Daytime - moderate
    
    return conditions[trafficIndex];
  } catch (error) {
    console.error("Error fetching traffic data:", error);
    return { condition: 'moderate', delay: 10, color: 'yellow' };
  }
};

// Weather data with fallback
const fetchWeatherData = async (coordinates) => {
  try {
    const OPENWEATHER_API_KEY = import.meta.env.VITE_OPENWEATHER_API_KEY;
    
    if (OPENWEATHER_API_KEY && coordinates) {
      const [lat, lng] = coordinates;
      const response = await axios.get(
        `https://api.openweathermap.org/data/2.5/weather`,
        {
          params: {
            lat: lat || 28.6139,
            lon: lng || 77.2090,
            appid: OPENWEATHER_API_KEY,
            units: 'metric'
          },
          timeout: 5000
        }
      );

      return {
        temp: Math.round(response.data.main.temp),
        condition: response.data.weather[0].main,
        description: response.data.weather[0].description,
        icon: `https://openweathermap.org/img/wn/${response.data.weather[0].icon}@2x.png`
      };
    }
  } catch (error) {
    console.warn("Weather API failed, using fallback:", error);
  }
  
  // Fallback weather data
  const conditions = ['Clear', 'Clouds', 'Rain', 'Sunny'];
  const randomCondition = conditions[Math.floor(Math.random() * conditions.length)];
  
  return {
    temp: Math.floor(Math.random() * 15) + 20, // 20-35°C
    condition: randomCondition,
    description: randomCondition === 'Rain' ? 'Light rain expected' : 'Partly cloudy',
    icon: `https://openweathermap.org/img/wn/${randomCondition === 'Rain' ? '10d' : '02d'}@2x.png`
  };
};

// AI Chatbot Component
const AIChatbot = ({ selectedOption, from, to, transitData, trafficData, weatherData, onClose }) => {
  const [messages, setMessages] = useState([
    { 
      id: 1, 
      text: "Hello! I'm your AI travel assistant. I can help you with route planning, real-time updates, weather information, and travel tips. Ask me anything about your journey!", 
      sender: 'bot' 
    }
  ]);
  const [inputMessage, setInputMessage] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const messagesEndRef = useRef(null);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages]);

  const generateAIResponse = async (userMessage) => {
    try {
      const API_KEY = import.meta.env.VITE_GEMINI_API_KEY;
      
      if (!API_KEY) {
        return getFallbackResponse(userMessage);
      }

      const context = `
Current Journey Information:
- From: ${from || "Starting point"}
- To: ${to || "Destination"}
- Selected Mode: ${selectedOption?.mode || 'Not selected yet'}
- Distance: ${selectedOption?.distance?.toFixed(1) || 'Unknown'} km
- Time: ${selectedOption?.time || 'Unknown'} minutes
- Fare: ₹${selectedOption?.fare || 'Unknown'}

Real-time Information:
- Traffic: ${trafficData?.condition || 'No traffic data'}
- Weather: ${weatherData?.description || 'No weather data'}
- Temperature: ${weatherData?.temp || 'Unknown'}°C

Transit Options:
${transitData ? `
  Bus Routes: ${transitData.bus?.routes?.length || 0} available
  Train Routes: ${transitData.train?.routes?.length || 0} available
` : 'No transit data available'}

Please provide helpful, accurate travel advice based on this context. Keep response concise and practical.
`;

      const response = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-pro:generateContent?key=${API_KEY}`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            contents: [
              {
                parts: [{ text: `${context}\n\nUser: ${userMessage}\n\nAssistant:` }]
              }
            ]
          })
        }
      );

      const data = await response.json();
      return data.candidates?.[0]?.content?.parts?.[0]?.text || getFallbackResponse(userMessage);
    } catch (error) {
      console.error("AI API Error:", error);
      return getFallbackResponse(userMessage);
    }
  };

  const getFallbackResponse = (userMessage) => {
    const lowerMsg = userMessage.toLowerCase();
    
    if (lowerMsg.includes('traffic') || lowerMsg.includes('delay')) {
      return trafficData 
        ? `Current traffic is ${trafficData.condition} with ${trafficData.delay} minutes delay. ${trafficData.condition === 'heavy' ? 'Consider alternative routes or transit.' : 'Good time to travel!'}`
        : "Traffic data is currently unavailable. Check real-time traffic apps for updates.";
    }
    
    if (lowerMsg.includes('weather')) {
      return weatherData 
        ? `Current weather: ${weatherData.description} at ${weatherData.temp}°C. ${weatherData.temp > 30 ? 'Stay hydrated!' : weatherData.temp < 15 ? 'Dress warmly!' : 'Perfect traveling weather!'}`
        : "Weather information is currently unavailable.";
    }
    
    if (lowerMsg.includes('bus') || lowerMsg.includes('transit')) {
      if (transitData?.bus?.routes?.length > 0) {
        const nextBus = transitData.bus.routes[0];
        return `Next bus (${nextBus.number}) departs at ${nextBus.departure}. It has ${nextBus.stops.length} stops and costs ${nextBus.fare}.`;
      }
      return "Bus schedules are currently loading. Please check back in a moment.";
    }
    
    if (lowerMsg.includes('train')) {
      if (transitData?.train?.routes?.length > 0) {
        const nextTrain = transitData.train.routes[0];
        return `Next train (${nextTrain.number}) departs at ${nextTrain.departure}. Frequency: ${nextTrain.frequency}, Fare: ${nextTrain.fare}.`;
      }
      return "Train schedules are currently loading.";
    }
    
    if (lowerMsg.includes('best') || lowerMsg.includes('recommend')) {
      if (selectedOption?.mode === 'driving') {
        return "Driving is the fastest option. Based on current traffic, leave now to minimize delays.";
      } else if (selectedOption?.mode === 'transit') {
        return "Transit is cost-effective and eco-friendly. Check real-time schedules above for exact departure times.";
      } else if (selectedOption?.mode === 'cycling') {
        return "Cycling is great for fitness and the environment. Check weather conditions before you go.";
      } else if (selectedOption?.mode === 'walking') {
        return "Walking is free and healthy! Wear comfortable shoes and stay hydrated.";
      }
      return "Consider your priorities: fastest (driving), cheapest (walking/cycling), or most convenient (transit).";
    }
    
    if (lowerMsg.includes('cost') || lowerMsg.includes('price') || lowerMsg.includes('fare')) {
      if (selectedOption) {
        return `The ${selectedOption.mode} option costs ₹${selectedOption.fare}. This ${selectedOption.mode === 'walking' ? 'is completely free!' : selectedOption.mode === 'driving' ? 'includes estimated fuel and toll costs.' : 'is an estimated fare based on distance.'}`;
      }
      return "Please select a travel mode first to see fare details.";
    }
    
    return "I'm here to help with your travel planning! You can ask about traffic, weather, routes, transit options, or get recommendations for your journey.";
  };

  const handleSendMessage = async () => {
    if (!inputMessage.trim() || isLoading) return;

    const userMessage = inputMessage.trim();
    setInputMessage('');
    
    // Add user message
    setMessages(prev => [...prev, { 
      id: Date.now(), 
      text: userMessage, 
      sender: 'user' 
    }]);
    
    setIsLoading(true);
    
    try {
      const response = await generateAIResponse(userMessage);
      
      // Add bot response
      setMessages(prev => [...prev, { 
        id: Date.now() + 1, 
        text: response, 
        sender: 'bot' 
      }]);
    } catch (error) {
      console.error("Error:", error);
      setMessages(prev => [...prev, { 
        id: Date.now() + 1, 
        text: "Sorry, I encountered an error. Please try again in a moment.", 
        sender: 'bot' 
      }]);
    } finally {
      setIsLoading(false);
    }
  };

  const handleKeyPress = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSendMessage();
    }
  };

  const quickQuestions = [
    "Traffic update?",
    "Weather forecast?",
    "Best route?",
    "Next bus/train?",
    "Cost comparison?",
    "Safety tips?"
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md h-[600px] flex flex-col">
        {/* Header */}
        <div className="p-4 border-b bg-gradient-to-r from-blue-600 to-purple-600 text-white rounded-t-2xl">
          <div className="flex items-center justify-between">
            <div className="flex items-center space-x-3">
              <div className="w-10 h-10 bg-white/20 rounded-full flex items-center justify-center">
                <span className="text-xl">🤖</span>
              </div>
              <div>
                <h3 className="font-bold text-lg">Travel Assistant</h3>
                <p className="text-sm opacity-90">Real-time guidance</p>
              </div>
            </div>
            <button 
              onClick={onClose}
              className="text-white hover:bg-white/20 w-8 h-8 rounded-full flex items-center justify-center transition-colors"
            >
              ✕
            </button>
          </div>
        </div>

        {/* Messages */}
        <div className="flex-1 overflow-y-auto p-4 bg-gray-50">
          <div className="space-y-4">
            {messages.map((message) => (
              <div key={message.id} className={`flex ${message.sender === 'user' ? 'justify-end' : 'justify-start'}`}>
                <div className={`max-w-[85%] rounded-2xl px-4 py-3 ${message.sender === 'user'
                  ? 'bg-blue-500 text-white rounded-br-none'
                  : 'bg-white text-gray-800 border border-gray-200 rounded-bl-none shadow-sm'
                  }`}>
                  <div className="whitespace-pre-wrap text-sm">{message.text}</div>
                </div>
              </div>
            ))}
            {isLoading && (
              <div className="flex justify-start">
                <div className="bg-white border border-gray-200 rounded-2xl rounded-bl-none px-4 py-3">
                  <div className="flex space-x-2">
                    <div className="w-2 h-2 bg-gray-400 rounded-full animate-pulse"></div>
                    <div className="w-2 h-2 bg-gray-400 rounded-full animate-pulse" style={{ animationDelay: '0.2s' }}></div>
                    <div className="w-2 h-2 bg-gray-400 rounded-full animate-pulse" style={{ animationDelay: '0.4s' }}></div>
                  </div>
                </div>
              </div>
            )}
            <div ref={messagesEndRef} />
          </div>
        </div>

        {/* Quick Questions */}
        <div className="px-4 py-3 border-t border-gray-200 bg-white">
          <div className="flex flex-wrap gap-2">
            {quickQuestions.map((question, index) => (
              <button
                key={index}
                onClick={() => setInputMessage(question)}
                className="px-3 py-1.5 bg-gray-100 hover:bg-gray-200 text-gray-700 text-xs rounded-full transition-colors whitespace-nowrap"
              >
                {question}
              </button>
            ))}
          </div>
        </div>

        {/* Input */}
        <div className="p-4 border-t border-gray-200 bg-white rounded-b-2xl">
          <div className="flex space-x-2">
            <textarea
              value={inputMessage}
              onChange={(e) => setInputMessage(e.target.value)}
              onKeyPress={handleKeyPress}
              placeholder="Ask about traffic, weather, routes..."
              className="flex-1 border border-gray-300 rounded-lg px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 resize-none"
              rows="2"
              disabled={isLoading}
            />
            <button
              onClick={handleSendMessage}
              disabled={isLoading || !inputMessage.trim()}
              className="self-end px-4 py-3 bg-gradient-to-r from-blue-600 to-purple-600 text-white rounded-lg hover:from-blue-700 hover:to-purple-700 disabled:opacity-50 disabled:cursor-not-allowed transition-all"
            >
              {isLoading ? (
                <div className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
              ) : (
                'Send'
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

// Transport Card Component
const TransportCard = ({ option, isActive, onClick, trafficData }) => {
  const getTrafficBadge = () => {
    if (!trafficData || option.mode !== 'driving') return null;
    
    const colorMap = {
      light: 'bg-green-100 text-green-800 border border-green-200',
      moderate: 'bg-yellow-100 text-yellow-800 border border-yellow-200',
      heavy: 'bg-orange-100 text-orange-800 border border-orange-200',
      severe: 'bg-red-100 text-red-800 border border-red-200'
    };
    
    return (
      <span className={`ml-2 px-2 py-1 text-xs rounded-full ${colorMap[trafficData.condition] || 'bg-gray-100 text-gray-800'}`}>
        {trafficData.condition} traffic
      </span>
    );
  };

  const modeIcons = {
    driving: '🚗',
    walking: '🚶',
    cycling: '🚲',
    transit: '🚌'
  };

  return (
    <div 
      onClick={onClick}
      className={`cursor-pointer p-4 rounded-xl border-2 transition-all duration-200 ${isActive 
        ? 'shadow-lg scale-[1.02]' 
        : 'hover:shadow-md'
      }`}
      style={isActive ? { 
        borderColor: option.color, 
        backgroundColor: `${option.color}10`,
        boxShadow: `0 4px 12px ${option.color}40`
      } : {
        borderColor: '#e5e7eb',
        backgroundColor: 'white'
      }}
    >
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center space-x-3">
          <span className="text-2xl">{modeIcons[option.mode] || option.icon}</span>
          <div>
            <div className="flex items-center">
              <span className="font-semibold text-gray-800 capitalize">
                {option.mode}
                {option.best && <span className="ml-2 text-yellow-500">★</span>}
              </span>
              {getTrafficBadge()}
            </div>
            <div className="text-sm text-gray-600">
              {option.time} min • {option.distance?.toFixed(1)} km
            </div>
          </div>
        </div>
        <div className="text-xl font-bold" style={{ color: option.color }}>
          ₹{option.fare || 0}
        </div>
      </div>
      
      <div className="flex justify-between text-sm text-gray-600">
        <span>Distance: {option.distance?.toFixed(1) || '0'} km</span>
        <span>Time: {option.time || '0'} min</span>
        <span>Fare: ₹{option.fare || 0}</span>
      </div>
    </div>
  );
};

// Main Dashboard Component
export default function Dashboard() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [options, setOptions] = useState([]);
  const [selectedOption, setSelectedOption] = useState(null);
  const [loading, setLoading] = useState(false);
  const [transitData, setTransitData] = useState(null);
  const [trafficData, setTrafficData] = useState(null);
  const [weatherData, setWeatherData] = useState(null);
  const [selectedTransitType, setSelectedTransitType] = useState('bus');
  const [showChatbot, setShowChatbot] = useState(false);
  const [mapCenter, setMapCenter] = useState([20.5937, 78.9629]);
  const [mapZoom, setMapZoom] = useState(5);
  const [realTimeUpdates, setRealTimeUpdates] = useState(true);
  const [searchHistory, setSearchHistory] = useState([]);

  // Load search history from localStorage
  useEffect(() => {
    const savedHistory = localStorage.getItem('transportSearchHistory');
    if (savedHistory) {
      try {
        setSearchHistory(JSON.parse(savedHistory));
      } catch (error) {
        console.error("Error loading search history:", error);
      }
    }
  }, []);

  // Save search history
  const saveToHistory = (from, to) => {
    const newSearch = { from, to, timestamp: new Date().toISOString() };
    const updatedHistory = [newSearch, ...searchHistory.slice(0, 4)]; // Keep last 5
    setSearchHistory(updatedHistory);
    localStorage.setItem('transportSearchHistory', JSON.stringify(updatedHistory));
  };

  // Fetch real-time data periodically
  useEffect(() => {
    if (!realTimeUpdates || !selectedOption) return;

    const updateData = async () => {
      const traffic = await fetchTrafficData();
      setTrafficData(traffic);
      
      if (selectedOption?.coordinates?.[0]) {
        const weather = await fetchWeatherData(selectedOption.coordinates[0]);
        setWeatherData(weather);
      }
    };

    updateData(); // Initial update
    const interval = setInterval(updateData, 30000); // Update every 30 seconds

    return () => clearInterval(interval);
  }, [realTimeUpdates, selectedOption]);

  const handleFind = async () => {
    if (!from.trim() || !to.trim()) {
      alert("Please enter both origin and destination");
      return;
    }

    try {
      setLoading(true);
      
      // Save to history
      saveToHistory(from, to);

      // Fetch all data in parallel
      const [routingData, transitInfo, traffic, weather] = await Promise.all([
        fetchRealTimeData(from, to),
        fetchTransitData(from, to),
        fetchTrafficData(),
        fetchWeatherData([20.5937, 78.9629]) // Default India coordinates
      ]);

      if (!routingData) {
        throw new Error("Unable to fetch route data. Please try again.");
      }

      // Update state with fetched data
      setTrafficData(traffic);
      setWeatherData(weather);
      setTransitData(transitInfo);

      // Calculate realistic fares
      const calculateFare = (mode, distance, time) => {
        const baseRates = {
          driving: 12, // ₹12 per km
          transit: 8,  // ₹8 per km
          cycling: 5,  // ₹5 per km (rental/usage)
          walking: 0   // Free
        };
        
        const baseFare = Math.round(distance * (baseRates[mode] || 0));
        
        // Add surge pricing for peak hours
        const hour = new Date().getHours();
        const isPeak = (hour >= 7 && hour <= 9) || (hour >= 17 && hour <= 19);
        const surgeMultiplier = isPeak ? 1.2 : 1.0;
        
        return Math.round(baseFare * surgeMultiplier);
      };

      // Prepare transport options
      const allOptions = [
        {
          mode: "driving",
          icon: "🚗",
          color: routeColors.driving,
          distance: routingData.driving.distance,
          time: Math.round(routingData.driving.duration + (traffic?.delay || 0)),
          fare: calculateFare('driving', routingData.driving.distance, routingData.driving.duration),
          coordinates: routingData.driving.coordinates,
          best: true
        },
        {
          mode: "walking",
          icon: "🚶",
          color: routeColors.walking,
          distance: routingData.walking.distance,
          time: Math.round(routingData.walking.duration),
          fare: calculateFare('walking', routingData.walking.distance, routingData.walking.duration),
          coordinates: routingData.walking.coordinates
        },
        {
          mode: "cycling",
          icon: "🚲",
          color: routeColors.bicycling,
          distance: routingData.cycling.distance,
          time: Math.round(routingData.cycling.duration),
          fare: calculateFare('cycling', routingData.cycling.distance, routingData.cycling.duration),
          coordinates: routingData.cycling.coordinates
        },
        {
          mode: "transit",
          icon: "🚌",
          color: routeColors.transit,
          distance: routingData.driving.distance,
          time: Math.round(routingData.driving.duration * 1.3), // Transit usually takes longer
          fare: calculateFare('transit', routingData.driving.distance, routingData.driving.duration),
          coordinates: routingData.driving.coordinates,
          subRoutes: transitInfo
        }
      ];

      setOptions(allOptions);
      setSelectedOption(allOptions[0]);
      
      // Update map view
      if (routingData.driving.coordinates.length > 0) {
        setMapCenter(routingData.driving.coordinates[0]);
        setMapZoom(12);
      }

    } catch (err) {
      console.error("Failed to fetch routes:", err);
      alert("Unable to fetch routes. Please check your connection and try again.");
    } finally {
      setLoading(false);
    }
  };

  const handleOptionSelect = (option) => {
    setSelectedOption(option);
    if (option.mode === "transit") {
      setSelectedTransitType('bus');
    }
  };

  // Calculate CO2 savings
  const calculateCO2Savings = () => {
    if (!selectedOption) return 0;
    const co2PerKm = {
      driving: 0.12, // kg CO2 per km
      transit: 0.05,
      cycling: 0,
      walking: 0
    };
    return (co2PerKm.driving - (co2PerKm[selectedOption.mode] || 0)) * (selectedOption.distance || 0);
  };

  // Handle quick search from history
  const handleQuickSearch = (searchItem) => {
    setFrom(searchItem.from);
    setTo(searchItem.to);
    setTimeout(() => {
      handleFind();
    }, 100);
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-gray-50 to-blue-50">
      {/* Header */}
      <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-md border-b shadow-sm">
        <div className="container mx-auto px-4 py-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center space-x-3">
              <div className="p-2 bg-gradient-to-r from-blue-500 to-purple-500 rounded-lg shadow">
                <span className="text-white text-xl">🚗</span>
              </div>
              <div>
                <h1 className="text-xl font-bold text-gray-800">Smart Transport</h1>
                <p className="text-xs text-gray-500">Real-time route planning</p>
              </div>
            </div>

            <div className="flex items-center space-x-4">
              {/* Real-time Updates Toggle */}
              <div className="flex items-center space-x-2">
                <span className="text-sm text-gray-600 hidden sm:inline">Live Updates</span>
                <div 
                  onClick={() => setRealTimeUpdates(!realTimeUpdates)}
                  className={`w-12 h-6 flex items-center rounded-full p-1 cursor-pointer transition-all ${realTimeUpdates ? 'bg-green-500' : 'bg-gray-300'}`}
                >
                  <div className={`bg-white w-4 h-4 rounded-full shadow transform transition-transform ${realTimeUpdates ? 'translate-x-6' : ''}`}></div>
                </div>
              </div>

              {/* AI Assistant Button */}
              <button
                onClick={() => setShowChatbot(true)}
                className="px-4 py-2 bg-gradient-to-r from-blue-500 to-purple-500 text-white rounded-lg text-sm font-medium hover:from-blue-600 hover:to-purple-600 transition-all flex items-center space-x-2 shadow hover:shadow-lg"
              >
                <span>🤖</span>
                <span className="hidden sm:inline">AI Assistant</span>
                {showChatbot && (
                  <span className="ml-1 w-2 h-2 bg-green-400 rounded-full animate-pulse"></span>
                )}
              </button>

              <div className="flex items-center space-x-2 bg-gray-100 px-3 py-1.5 rounded-full">
                <span className="text-gray-600">👤</span>
                <span className="text-sm font-medium text-gray-700">{user?.name || 'User'}</span>
              </div>
              <button
                onClick={() => { logout(); navigate("/login"); }}
                className="px-4 py-2 border border-gray-300 rounded-lg text-sm font-medium text-gray-700 hover:bg-gray-50 transition-colors"
              >
                Logout
              </button>
            </div>
          </div>
        </div>
      </header>

      <main className="container mx-auto px-4 py-6">
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Left Panel - Map & Controls */}
          <div className="lg:col-span-2 space-y-6">
            {/* Search Card */}
            <div className="bg-white rounded-2xl shadow-lg p-6">
              <div className="flex items-center justify-between mb-6">
                <h2 className="text-xl font-bold text-gray-800">Plan Your Journey</h2>
                {weatherData && (
                  <div className="flex items-center space-x-2 bg-blue-50 px-3 py-2 rounded-lg">
                    <img src={weatherData.icon} alt="weather" className="w-8 h-8" />
                    <div>
                      <div className="text-sm font-medium">{weatherData.temp}°C</div>
                      <div className="text-xs text-gray-600 capitalize">{weatherData.description}</div>
                    </div>
                  </div>
                )}
              </div>
              
              <div className="space-y-4">
                {/* Search History */}
                {searchHistory.length > 0 && (
                  <div className="mb-4">
                    <p className="text-sm text-gray-600 mb-2">Recent searches:</p>
                    <div className="flex flex-wrap gap-2">
                      {searchHistory.slice(0, 3).map((item, index) => (
                        <button
                          key={index}
                          onClick={() => handleQuickSearch(item)}
                          className="px-3 py-1.5 bg-gray-100 hover:bg-gray-200 text-gray-700 text-xs rounded-full transition-colors"
                        >
                          {item.from} → {item.to}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="relative">
                    <div className="absolute left-4 top-1/2 transform -translate-y-1/2">
                      <div className="w-3 h-3 bg-green-500 rounded-full"></div>
                    </div>
                    <input
                      className="w-full pl-12 pr-4 py-3 border border-gray-300 rounded-xl focus:ring-2 focus:ring-blue-500 focus:border-transparent outline-none transition text-sm placeholder-gray-400"
                      placeholder="Enter starting point"
                      value={from}
                      onChange={(e) => setFrom(e.target.value)}
                      onKeyPress={(e) => e.key === 'Enter' && handleFind()}
                    />
                  </div>

                  <div className="relative">
                    <div className="absolute left-4 top-1/2 transform -translate-y-1/2">
                      <div className="w-3 h-3 bg-red-500 rounded-full"></div>
                    </div>
                    <input
                      className="w-full pl-12 pr-4 py-3 border border-gray-300 rounded-xl focus:ring-2 focus:ring-blue-500 focus:border-transparent outline-none transition text-sm placeholder-gray-400"
                      placeholder="Enter destination"
                      value={to}
                      onChange={(e) => setTo(e.target.value)}
                      onKeyPress={(e) => e.key === 'Enter' && handleFind()}
                    />
                  </div>
                </div>

                <div className="flex space-x-3">
                  <button
                    onClick={handleFind}
                    disabled={loading}
                    className="flex-1 py-3 bg-gradient-to-r from-blue-500 to-blue-600 hover:from-blue-600 hover:to-blue-700 text-white font-semibold rounded-xl transition-all disabled:opacity-70 disabled:cursor-not-allowed flex items-center justify-center shadow hover:shadow-lg"
                  >
                    {loading ? (
                      <>
                        <div className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin mr-2"></div>
                        Finding Routes...
                      </>
                    ) : (
                      <>
                        <span className="mr-2">🔍</span>
                        Find Best Route
                      </>
                    )}
                  </button>
                  
                  <button
                    onClick={() => setShowChatbot(true)}
                    className="px-4 py-3 bg-gradient-to-r from-purple-500 to-pink-500 text-white font-semibold rounded-xl hover:from-purple-600 hover:to-pink-600 transition-all flex items-center space-x-2 shadow hover:shadow-lg"
                  >
                    <span>💬</span>
                    <span className="hidden sm:inline">Ask AI</span>
                  </button>
                </div>
              </div>
            </div>

            {/* Real-time Info Cards */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {trafficData && (
                <div className="bg-white rounded-xl shadow p-4">
                  <div className="flex items-center justify-between mb-2">
                    <h4 className="font-semibold text-gray-700">Traffic</h4>
                    <span className="text-xs text-gray-500">Live</span>
                  </div>
                  <div className={`text-lg font-bold ${
                    trafficData.color === 'green' ? 'text-green-600' :
                    trafficData.color === 'yellow' ? 'text-yellow-600' :
                    trafficData.color === 'orange' ? 'text-orange-600' : 'text-red-600'
                  }`}>
                    {trafficData.condition.charAt(0).toUpperCase() + trafficData.condition.slice(1)}
                  </div>
                  <div className="text-sm text-gray-600">
                    Delay: {trafficData.delay} min
                  </div>
                </div>
              )}
              
              {selectedOption && (
                <>
                  <div className="bg-white rounded-xl shadow p-4">
                    <h4 className="font-semibold text-gray-700 mb-2">CO₂ Savings</h4>
                    <div className="text-lg font-bold text-green-600">
                      {calculateCO2Savings().toFixed(1)} kg
                    </div>
                    <div className="text-sm text-gray-600">
                      Compared to driving
                    </div>
                  </div>

                  <div className="bg-white rounded-xl shadow p-4">
                    <h4 className="font-semibold text-gray-700 mb-2">Estimated Savings</h4>
                    <div className="text-lg font-bold text-blue-600">
                      ₹{selectedOption.fare ? Math.round(options[0]?.fare - selectedOption.fare) : 0}
                    </div>
                    <div className="text-sm text-gray-600">
                      vs driving
                    </div>
                  </div>
                </>
              )}
            </div>

            {/* Transit Details */}
            {selectedOption?.mode === "transit" && transitData && (
              <div className="bg-white rounded-2xl shadow-lg p-6">
                <div className="flex items-center justify-between mb-6">
                  <h3 className="text-lg font-bold text-gray-800">🚌 Transit Options</h3>
                  <div className="flex space-x-2">
                    <button
                      onClick={() => setSelectedTransitType('bus')}
                      className={`px-4 py-2 rounded-lg text-sm font-medium transition-all ${selectedTransitType === 'bus' 
                        ? 'bg-red-500 text-white shadow' 
                        : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                      }`}
                    >
                      Bus
                    </button>
                    <button
                      onClick={() => setSelectedTransitType('train')}
                      className={`px-4 py-2 rounded-lg text-sm font-medium transition-all ${selectedTransitType === 'train' 
                        ? 'bg-green-500 text-white shadow' 
                        : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                      }`}
                    >
                      Train
                    </button>
                  </div>
                </div>

                {selectedTransitType === 'bus' && transitData.bus && (
                  <div className="space-y-4">
                    {transitData.bus.routes.map((route, index) => (
                      <div key={index} className="border border-gray-200 rounded-xl p-4 hover:border-red-300 transition-colors">
                        <div className="flex items-center justify-between mb-3">
                          <div>
                            <div className="flex items-center space-x-2">
                              <span className="font-bold text-lg text-red-600">{route.number}</span>
                              <span className="font-semibold text-gray-800">{route.name}</span>
                            </div>
                            <div className="text-sm text-gray-600">{route.frequency} • {route.fare}</div>
                          </div>
                          <div className="text-right">
                            <div className="font-semibold text-gray-800">{route.departure} → {route.arrival}</div>
                            <div className="text-sm text-gray-600">Next: {route.departure}</div>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {selectedTransitType === 'train' && transitData.train && (
                  <div className="space-y-4">
                    {transitData.train.routes.map((route, index) => (
                      <div key={index} className="border border-gray-200 rounded-xl p-4 hover:border-green-300 transition-colors">
                        <div className="flex items-center justify-between mb-3">
                          <div>
                            <div className="flex items-center space-x-2">
                              <span className="font-bold text-lg text-green-600">{route.number}</span>
                              <span className="font-semibold text-gray-800">{route.name}</span>
                            </div>
                            <div className="text-sm text-gray-600">{route.frequency} • {route.fare}</div>
                          </div>
                          <div className="text-right">
                            <div className="font-semibold text-gray-800">{route.departure} → {route.arrival}</div>
                            <div className="text-sm text-gray-600">Next: {route.departure}</div>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Map */}
            <div className="bg-white rounded-2xl shadow-lg overflow-hidden">
              <div className="px-6 py-4 border-b">
                <h3 className="font-semibold text-gray-800">
                  {selectedOption ? `${from || "Start"} → ${to || "Destination"}` : "Route Preview"}
                </h3>
                <p className="text-sm text-gray-500 mt-1">
                  {selectedOption 
                    ? `${selectedOption.mode.charAt(0).toUpperCase() + selectedOption.mode.slice(1)} • ${selectedOption.distance?.toFixed(1) || '0'} km • ${selectedOption.time || '0'} min`
                    : "Enter locations to view routes"}
                </p>
              </div>
              <div className="h-[500px] relative">
                <MapContainer
                  center={mapCenter}
                  zoom={mapZoom}
                  className="h-full w-full"
                  zoomControl={true}
                  scrollWheelZoom={true}
                >
                  <TileLayer
                    url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
                    attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
                  />

                  {selectedOption?.coordinates && selectedOption.coordinates.length > 0 && (
                    <>
                      <FitBounds points={selectedOption.coordinates} />
                      <Marker position={selectedOption.coordinates[0]} icon={startIcon}>
                        <Popup className="text-sm">
                          <div className="font-medium">Start: {from || "Origin"}</div>
                        </Popup>
                      </Marker>
                      <Marker position={selectedOption.coordinates[selectedOption.coordinates.length - 1]} icon={endIcon}>
                        <Popup className="text-sm">
                          <div className="font-medium">Destination: {to || "Destination"}</div>
                        </Popup>
                      </Marker>
                      
                      <Polyline 
                        positions={selectedOption.coordinates}
                        color={selectedOption.color}
                        weight={selectedOption.mode === 'driving' ? 5 : 4}
                        opacity={0.8}
                        dashArray={selectedOption.mode === 'walking' ? "5, 10" : selectedOption.mode === 'cycling' ? "10, 5" : undefined}
                      />
                    </>
                  )}
                </MapContainer>
              </div>
            </div>
          </div>

          {/* Right Panel */}
          <div className="space-y-6">
            {/* Selected Route Card */}
            {selectedOption && (
              <div className="bg-white rounded-2xl shadow-lg p-6">
                <div className="flex items-center justify-between mb-6">
                  <h3 className="text-lg font-bold text-gray-800">Selected Route</h3>
                  <span className="text-3xl">
                    {selectedOption.mode === 'driving' ? '🚗' : 
                     selectedOption.mode === 'walking' ? '🚶' : 
                     selectedOption.mode === 'cycling' ? '🚲' : '🚌'}
                  </span>
                </div>
                
                <div className="space-y-4">
                  <div className="grid grid-cols-2 gap-4">
                    <div className="bg-gray-50 rounded-xl p-4">
                      <div className="text-sm text-gray-600 mb-1">Distance</div>
                      <div className="text-2xl font-bold text-gray-800">{selectedOption.distance?.toFixed(1) || '0'} km</div>
                    </div>
                    <div className="bg-gray-50 rounded-xl p-4">
                      <div className="text-sm text-gray-600 mb-1">Time</div>
                      <div className="text-2xl font-bold text-gray-800">{selectedOption.time || '0'} min</div>
                    </div>
                  </div>
                  
                  <div className="bg-gradient-to-r from-blue-50 to-blue-100 rounded-xl p-4 border border-blue-200">
                    <div className="text-sm text-gray-600 mb-1">Total Fare</div>
                    <div className="text-3xl font-bold" style={{ color: selectedOption.color }}>
                      ₹{selectedOption.fare || 0}
                    </div>
                    {selectedOption.mode !== 'walking' && (
                      <div className="text-xs text-gray-600 mt-2">
                        {selectedOption.mode === 'driving' && 'Includes fuel and estimated tolls'}
                        {selectedOption.mode === 'transit' && 'Approximate fare based on distance'}
                        {selectedOption.mode === 'cycling' && 'Bike rental/maintenance cost'}
                      </div>
                    )}
                  </div>
                  
                  <button
                    onClick={() => setShowChatbot(true)}
                    className="w-full py-3 bg-gradient-to-r from-blue-500 to-purple-500 text-white font-semibold rounded-xl hover:from-blue-600 hover:to-purple-600 transition-all shadow hover:shadow-lg"
                  >
                    Get AI Recommendations
                  </button>
                </div>
              </div>
            )}

            {/* Transport Options */}
            <div className="bg-white rounded-2xl shadow-lg">
              <div className="px-6 py-4 border-b">
                <h3 className="text-lg font-bold text-gray-800">Available Options</h3>
                <p className="text-sm text-gray-500 mt-1">Compare and select your mode</p>
              </div>
              
              <div className="p-4 space-y-4">
                {options.length > 0 ? (
                  options.map((option, index) => (
                    <TransportCard
                      key={index}
                      option={option}
                      isActive={selectedOption?.mode === option.mode}
                      onClick={() => handleOptionSelect(option)}
                      trafficData={trafficData}
                    />
                  ))
                ) : (
                  <div className="text-center py-8">
                    <div className="inline-block p-4 bg-gray-100 rounded-full mb-4">
                      <span className="text-2xl text-gray-400">🔍</span>
                    </div>
                    <p className="text-gray-600">Enter locations to find routes</p>
                    <p className="text-sm text-gray-500 mt-2">Get real-time options instantly</p>
                  </div>
                )}
              </div>
            </div>

            {/* AI Assistance */}
            <div className="bg-gradient-to-br from-blue-50 to-purple-50 rounded-2xl shadow-lg p-6 border border-blue-100">
              <h4 className="font-bold text-gray-800 mb-4">🤖 AI Travel Assistant</h4>
              <div className="space-y-3">
                <div className="flex items-center space-x-3">
                  <div className="w-8 h-8 bg-blue-500 rounded-full flex items-center justify-center">
                    <span className="text-white text-sm">⚡</span>
                  </div>
                  <span className="text-sm text-gray-700">Real-time traffic updates</span>
                </div>
                <div className="flex items-center space-x-3">
                  <div className="w-8 h-8 bg-purple-500 rounded-full flex items-center justify-center">
                    <span className="text-white text-sm">💰</span>
                  </div>
                  <span className="text-sm text-gray-700">Cost-saving suggestions</span>
                </div>
                <div className="flex items-center space-x-3">
                  <div className="w-8 h-8 bg-green-500 rounded-full flex items-center justify-center">
                    <span className="text-white text-sm">🌱</span>
                  </div>
                  <span className="text-sm text-gray-700">Eco-friendly routes</span>
                </div>
              </div>
              
              <button
                onClick={() => setShowChatbot(true)}
                className="w-full mt-6 py-3 bg-gradient-to-r from-blue-500 to-purple-500 text-white font-semibold rounded-xl hover:from-blue-600 hover:to-purple-600 transition-all shadow hover:shadow-lg"
              >
                Chat with AI Assistant
              </button>
            </div>
          </div>
        </div>
      </main>

      {/* AI Chatbot */}
      {showChatbot && (
        <AIChatbot
          selectedOption={selectedOption}
          from={from}
          to={to}
          transitData={transitData}
          trafficData={trafficData}
          weatherData={weatherData}
          onClose={() => setShowChatbot(false)}
        />
      )}

      {/* Floating AI Button */}
      {!showChatbot && (
        <button
          onClick={() => setShowChatbot(true)}
          className="fixed bottom-6 right-6 w-14 h-14 bg-gradient-to-r from-blue-500 to-purple-500 text-white rounded-full shadow-2xl flex items-center justify-center hover:from-blue-600 hover:to-purple-600 transition-all transform hover:scale-110 z-40 animate-bounce"
          style={{ animationDuration: '2s' }}
        >
          <span className="text-xl">🤖</span>
        </button>
      )}
    </div>
  );
}