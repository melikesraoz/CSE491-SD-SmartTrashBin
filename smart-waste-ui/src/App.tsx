import { useEffect, useRef, useState, useCallback } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { Box, Button, LinearProgress, Snackbar, Alert } from "@mui/material";
import trashBin from "./assets/binRed.png";
import './App.css';

interface BinPoint {
  id: number;
  lat: number;
  lng: number;
  title: string;
  fill: number;
}

const App: React.FC = () => {
  const mapRef = useRef<L.Map | null>(null);

  const greenIcon = L.icon({
    iconUrl: trashBin,
    shadowUrl: trashBin,
    iconSize: [40, 40],
    shadowSize: [0, 0],
    iconAnchor: [20, 40],
    shadowAnchor: [0, 0],
    popupAnchor: [-3, -76]
  });

  const [points, setPoints] = useState<BinPoint[]>([]);

  // API functions
  const fetchBins = async () => {
    try {
      const response = await fetch('/api/v1/bins');
      if (!response.ok) throw new Error('Failed to fetch bins');
      const data = await response.json();
      setPoints(data.bins);
    } catch (error) {
      console.error('Error fetching bins:', error);
    }
  };

  const createBin = async (binData: Omit<BinPoint, 'id'>) => {
    try {
      const response = await fetch('/api/v1/bins', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(binData),
      });
      if (!response.ok) throw new Error('Failed to create bin');
      const newBin = await response.json();
      setPoints(prev => [...prev, newBin]);
      return newBin;
    } catch (error) {
      console.error('Error creating bin:', error);
      throw error;
    }
  };

  const deleteBin = async (binId: number) => {
    try {
      const response = await fetch(`/api/v1/bins/${binId}`, {
        method: 'DELETE',
      });
      if (!response.ok) throw new Error('Failed to delete bin');
      setPoints(prev => prev.filter(bin => bin.id !== binId));
    } catch (error) {
      console.error('Error deleting bin:', error);
      throw error;
    }
  };

  const updateBin = async (binId: number, binData: Partial<Omit<BinPoint, 'id'>>) => {
    try {
      const response = await fetch(`/api/v1/bins/${binId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(binData),
      });
      if (!response.ok) throw new Error('Failed to update bin');
      const updatedBin = await response.json();
      setPoints(prev => prev.map(bin => bin.id === binId ? updatedBin : bin));
      return updatedBin;
    } catch (error) {
      console.error('Error updating bin:', error);
      throw error;
    }
  };

  // Edit modal state
  const [editingBin, setEditingBin] = useState<BinPoint | null>(null);
  const [editForm, setEditForm] = useState({ title: '', fill: 0, lat: 0, lng: 0 });
  const editMarkerRef = useRef<L.Marker | null>(null);

  const openEditModal = useCallback((bin: BinPoint) => {
    setEditingBin(bin);
    setEditForm({ title: bin.title, fill: bin.fill, lat: bin.lat, lng: bin.lng });
    // Close any open popup
    mapRef.current?.closePopup();
  }, []);

  const closeEditModal = () => {
    setEditingBin(null);
    if (editMarkerRef.current && mapRef.current) {
      mapRef.current.removeLayer(editMarkerRef.current);
      editMarkerRef.current = null;
    }
  };

  const handleEditSave = async () => {
    if (!editingBin) return;
    try {
      await updateBin(editingBin.id, {
        title: editForm.title,
        fill: editForm.fill,
        lat: editForm.lat,
        lng: editForm.lng,
      });
      setNotification({ open: true, message: 'Bin başarıyla güncellendi!', severity: 'success' });
      closeEditModal();
    } catch {
      setNotification({ open: true, message: 'Güncelleme başarısız oldu.', severity: 'error' });
    }
  };

  // Draggable edit marker effect
  useEffect(() => {
    if (!mapRef.current) return;

    // Clean up previous edit marker
    if (editMarkerRef.current) {
      mapRef.current.removeLayer(editMarkerRef.current);
      editMarkerRef.current = null;
    }

    if (editingBin) {
      const editIcon = L.icon({
        iconUrl: trashBin,
        iconSize: [48, 48],
        iconAnchor: [24, 48],
        popupAnchor: [-3, -50],
        className: 'edit-draggable-icon',
      });

      const marker = L.marker([editForm.lat, editForm.lng], {
        icon: editIcon,
        draggable: true,
        zIndexOffset: 1000,
      }).addTo(mapRef.current);

      marker.bindTooltip('Sürükleyerek konumu değiştirin', {
        permanent: false,
        direction: 'top',
        offset: [0, -50],
      });

      marker.on('dragend', () => {
        const pos = marker.getLatLng();
        setEditForm(prev => ({ ...prev, lat: pos.lat, lng: pos.lng }));
      });

      editMarkerRef.current = marker;
    }

    return () => {
      if (editMarkerRef.current && mapRef.current) {
        mapRef.current.removeLayer(editMarkerRef.current);
        editMarkerRef.current = null;
      }
    };
  }, [editingBin]);

  // Upload functionality
  const [uploadProgress, setUploadProgress] = useState(0);
  const [isUploading, setIsUploading] = useState(false);
  const [notification, setNotification] = useState<{
    open: boolean;
    message: string;
    severity: 'success' | 'error' | 'warning' | 'info';
  }>({ open: false, message: '', severity: 'info' });

  const uploadFile = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    setIsUploading(true);
    setUploadProgress(0);
    setNotification({ open: false, message: '', severity: 'info' });

    try {
      const formData = new FormData();
      formData.append('file', file);

      // Create XMLHttpRequest for progress tracking
      const xhr = new XMLHttpRequest();

      // Progress tracking
      xhr.upload.addEventListener('progress', (e) => {
        if (e.lengthComputable) {
          const percentComplete = (e.loaded / e.total) * 100;
          setUploadProgress(percentComplete);
        }
      });

      // Handle completion
      xhr.addEventListener('load', () => {
        if (xhr.status === 201) {
          const response = JSON.parse(xhr.responseText);

          // Show success notification
          setNotification({
            open: true,
            message: response.message,
            severity: response.results.skipped_count > 0 ? 'warning' : 'success'
          });

          // Refresh bins data
          fetchBins();
        } else {
          const error = JSON.parse(xhr.responseText);
          setNotification({
            open: true,
            message: error.detail || 'Upload failed',
            severity: 'error'
          });
        }

        setIsUploading(false);
        setUploadProgress(0);
      });

      // Handle errors
      xhr.addEventListener('error', () => {
        setNotification({
          open: true,
          message: 'Network error during upload',
          severity: 'error'
        });
        setIsUploading(false);
        setUploadProgress(0);
      });

      // Send request
      xhr.open('POST', '/api/v1/bins/upload');
      xhr.send(formData);

    } catch (error) {
      console.error('Upload error:', error);
      setNotification({
        open: true,
        message: 'Upload failed. Please try again.',
        severity: 'error'
      });
      setIsUploading(false);
      setUploadProgress(0);
    }

    // Reset file input
    event.target.value = '';
  };

  function addMarker(
    map: L.Map,
    data: BinPoint,
    icon: L.Icon,
    onDelete: (id: number, marker: L.Marker) => void,
    onEdit: (bin: BinPoint) => void
  ) {
    const marker = L.marker([data.lat, data.lng], { icon, draggable: true }).addTo(map);

    const popupHtml = `
      <div class="marker-popup">
        <div class="marker-popup-title">${data.title}</div>
        <div class="marker-popup-details">
          <div class="marker-popup-row">
            <span class="marker-popup-label">Latitude:</span>
            <span class="marker-popup-value">${data.lat.toFixed(5)}</span>
          </div>
          <div class="marker-popup-row">
            <span class="marker-popup-label">Longitude:</span>
            <span class="marker-popup-value">${data.lng.toFixed(5)}</span>
          </div>
          <div class="marker-popup-row">
            <span class="marker-popup-label">Dolu:</span>
            <span class="marker-popup-value">%${data.fill.toFixed(2)}</span>
          </div>
        </div>
        <div class="marker-popup-actions">
          <button id="edit-${data.id}" class="marker-edit-btn">
             Düzenle
          </button>
          <button id="del-${data.id}" class="marker-delete-btn">
             Sil
          </button>
        </div>
      </div>
    `;
    // Update position when marker is dragged
    marker.on('dragend', async () => {
      const pos = marker.getLatLng();
      try {
        // Call API directly without updating state (to avoid re-render loop)
        const response = await fetch(`/api/v1/bins/${data.id}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ lat: pos.lat, lng: pos.lng }),
        });
        if (!response.ok) throw new Error('Failed to update');
      } catch (error) {
        marker.setLatLng([data.lat, data.lng]);
        console.error('Failed to update marker position:', error);
      }
    });

    marker.bindPopup(popupHtml);

    marker.on("popupopen", () => {
      const delBtn = document.getElementById(`del-${data.id}`);
      if (delBtn) {
        delBtn.onclick = () => {
          console.log("removed", data.id);
          onDelete(data.id, marker);
        };
      }
      const editBtn = document.getElementById(`edit-${data.id}`);
      if (editBtn) {
        editBtn.onclick = () => {
          onEdit(data);
        };
      }
    });

    return marker;
  }

  // Leaflet init
  useEffect(() => {
    if (mapRef.current) return;

    // Leaflet map init
    mapRef.current = L.map("map").setView([36.89488259077369, 30.649857090761955], 13);

    // Tile layer
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19,
      minZoom: 16,
      attribution:
        '&copy; <a href="http://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    }).addTo(mapRef.current);

    // Fetch bins on component mount
    fetchBins();
  }, []);

  // Update markers when points change
  useEffect(() => {
    if (!mapRef.current) return;

    // Clear existing markers
    mapRef.current.eachLayer((layer) => {
      if (layer instanceof L.Marker) {
        mapRef.current?.removeLayer(layer);
      }
    });

    // Add markers for each bin
    points.forEach(p => {
      addMarker(
        mapRef.current!,
        {
          id: p.id,
          lat: p.lat,
          lng: p.lng,
          title: p.title,
          fill: p.fill
        }, greenIcon, (binId, marker) => {
          deleteBin(binId);
          marker.removeFrom(mapRef.current!);
        }, (bin) => {
          openEditModal(bin);
        }
      );
    });
  }, [points, openEditModal]);

  const [isAddMode, setIsAddMode] = useState(false);

  // Toggle marker cursor on the map when add mode is active
  useEffect(() => {
    const mapContainer = document.getElementById('map');
    if (!mapContainer) return;
    if (isAddMode) {
      mapContainer.classList.add('marker-cursor-active');
    } else {
      mapContainer.classList.remove('marker-cursor-active');
    }
    return () => {
      mapContainer.classList.remove('marker-cursor-active');
    };
  }, [isAddMode]);

  // new marker
  useEffect(() => {
    if (!mapRef.current) return;

    const popup = L.popup();

    const onMapClick = (e: L.LeafletMouseEvent) => {
      console.log(isAddMode);
      if (!isAddMode) return;
      popup
        .setLatLng(e.latlng)
        .setContent(`
          <div class="popup-container">
            <div class="popup-coords">
              📍 ${e.latlng.lat.toFixed(5)}, ${e.latlng.lng.toFixed(5)}
            </div>

            <div class="popup-field">
              <label class="popup-label">Marker İsmi</label>
              <input 
                id="addTitle" 
                type="text" 
                placeholder="Başlık girin..."
                class="popup-input"
              />
            </div>

            <button id="addMarkerBtn" class="popup-button">
              ✓ Marker Ekle
            </button>
          </div>
        `)
        .openOn(mapRef.current!);

      setIsAddMode(false); // Revert cursor as soon as popup opens

      setTimeout(() => {
        const addButton = document.getElementById("addMarkerBtn");
        if (!addButton) return;

        addButton.onclick = async () => {
          const input = document.getElementById("addTitle") as HTMLInputElement | null;
          const markerTitle = input?.value || "Untitled Marker";
          const newMarkerData = {
            lat: e.latlng.lat,
            lng: e.latlng.lng,
            title: markerTitle,
            fill: Math.floor(Math.random() * 101)
          };

          try {
            await createBin(newMarkerData);
            console.log(`added new marker title: ${newMarkerData.title}`);
            popup.close();
          } catch (error) {
            console.error('Failed to create bin:', error);
            alert('Failed to create bin. Please try again.');
          }
        };
      });
    };

    mapRef.current.on("click", onMapClick);

    return () => {
      mapRef.current?.off("click", onMapClick);
      popup.off("add");
    };
  }, [isAddMode, createBin]);

  return (
    <>
      <Box sx={{ height: "100vh", width: "100vw" }}>
        {/* Leaflet map container */}
        <Box id="map" sx={{ height: "100%", width: "100%" }} />
      </Box>

      {/* Hidden file input for upload */}
      <input
        type="file"
        accept=".json,.txt,.csv"
        onChange={uploadFile}
        style={{ display: 'none' }}
        id="file-upload-input"
      />

      {/* Upload File Button */}
      <Button
        variant="contained"
        component="label"
        htmlFor="file-upload-input"
        disabled={isUploading}
        sx={{
          position: 'absolute',
          bottom: 70,
          right: 20,
          width: "140px",
          height: "44px",
          zIndex: 1000,
          bgcolor: "#007bff",
          color: "#ffffff",
          fontWeight: 600,
          fontSize: "14px",
          borderRadius: "8px",
          textTransform: "none",
          boxShadow: "0 4px 12px rgba(0, 123, 255, 0.3)",
          transition: "all 0.3s ease",
          '&:hover': {
            bgcolor: "#0056b3",
            transform: "translateY(-2px)",
            boxShadow: "0 6px 16px rgba(0, 123, 255, 0.4)",
          },
          '&:active': {
            transform: "translateY(0px)",
          },
          '&:disabled': {
            bgcolor: "#6c757d",
            color: "#ffffff",
            boxShadow: "none",
          }
        }}
      >
        {isUploading ? `Uploading ${Math.round(uploadProgress)}%` : "Upload File"}
      </Button>

      {/* Progress Bar */}
      {isUploading && (
        <Box
          sx={{
            position: 'absolute',
            bottom: 120,
            right: 20,
            left: 20,
            zIndex: 999,
          }}
        >
          <LinearProgress
            variant="determinate"
            value={uploadProgress}
            sx={{
              height: 6,
              borderRadius: 3,
              backgroundColor: 'rgba(255, 255, 255, 0.3)',
              '& .MuiLinearProgress-bar': {
                backgroundColor: '#007bff',
                borderRadius: 3,
              }
            }}
          />
        </Box>
      )}

      {/* Add Marker Button */}
      <Button
        sx={{
          position: 'absolute',
          bottom: 20,
          right: 20,
          width: "140px",
          height: "44px",
          zIndex: 1000,
          bgcolor: isAddMode ? "#ff4757" : "#23a200",
          color: "#ffffff",
          fontWeight: 600,
          fontSize: "14px",
          borderRadius: "8px",
          textTransform: "none",
          boxShadow: isAddMode
            ? "0 4px 12px rgba(255, 71, 87, 0.4)"
            : "0 4px 12px rgba(35, 162, 0, 0.4)",
          transition: "all 0.3s ease",
          '&:hover': {
            bgcolor: isAddMode ? "#ff3838" : "#1f8f00",
            transform: "translateY(-2px)",
            boxShadow: isAddMode
              ? "0 6px 16px rgba(255, 71, 87, 0.5)"
              : "0 6px 16px rgba(35, 162, 0, 0.5)",
          },
          '&:active': {
            transform: "translateY(0px)",
          }
        }}
        onClick={() => setIsAddMode(!isAddMode)}
      >
        {isAddMode ? "✕ Cancel" : "+ Add Marker"}
      </Button>

      {/* Edit Modal */}
      {editingBin && (
        <div className="edit-modal-overlay" onClick={closeEditModal}>
          <div className="edit-modal" onClick={e => e.stopPropagation()}>
            <h2 className="edit-modal-title">✏️ Bin Düzenle</h2>

            <div className="edit-modal-field">
              <label className="edit-modal-label">Başlık</label>
              <input
                className="edit-modal-input"
                type="text"
                value={editForm.title}
                onChange={e => setEditForm(prev => ({ ...prev, title: e.target.value }))}
                placeholder="Başlık girin..."
              />
            </div>

            <div className="edit-modal-field">
              <label className="edit-modal-label">Doluluk Oranı: %{editForm.fill}</label>
              <input
                className="edit-modal-slider"
                type="range"
                min={0}
                max={100}
                value={editForm.fill}
                onChange={e => setEditForm(prev => ({ ...prev, fill: Number(e.target.value) }))}
              />
              <div className="edit-modal-slider-labels">
                <span>0%</span>
                <span>50%</span>
                <span>100%</span>
              </div>
            </div>

            <div className="edit-modal-field">
              <label className="edit-modal-label">📍 Konum <span className="edit-modal-hint">(Haritadaki marker'ı sürükleyin)</span></label>
              <div className="edit-modal-coords">
                <div className="edit-modal-coord">
                  <span className="edit-modal-coord-label">Lat:</span>
                  <span className="edit-modal-coord-value">{editForm.lat.toFixed(6)}</span>
                </div>
                <div className="edit-modal-coord">
                  <span className="edit-modal-coord-label">Lng:</span>
                  <span className="edit-modal-coord-value">{editForm.lng.toFixed(6)}</span>
                </div>
              </div>
            </div>

            <div className="edit-modal-actions">
              <button className="edit-modal-cancel" onClick={closeEditModal}>İptal</button>
              <button className="edit-modal-save" onClick={handleEditSave}> Kaydet</button>
            </div>
          </div>
        </div>
      )}

      {/* Notification Snackbar */}
      <Snackbar
        open={notification.open}
        autoHideDuration={6000}
        onClose={() => setNotification(prev => ({ ...prev, open: false }))}
        anchorOrigin={{ vertical: 'top', horizontal: 'center' }}
        sx={{
          zIndex: 2000,
        }}
      >
        <Alert
          onClose={() => setNotification(prev => ({ ...prev, open: false }))}
          severity={notification.severity}
          sx={{
            minWidth: '300px',
            fontSize: '14px',
          }}
        >
          {notification.message}
        </Alert>
      </Snackbar>
    </>
  );
};

export default App;