import { ConnectButton } from '@rainbow-me/rainbowkit';
import '@rainbow-me/rainbowkit/styles.css';
import React, { useEffect, useState } from "react";
import { getContractReadOnly, getContractWithSigner } from "./components/useContract";
import "./App.css";
import { useAccount } from 'wagmi';
import { useFhevm, useEncrypt, useDecrypt } from '../fhevm-sdk/src';

interface SalaryData {
  id: string;
  name: string;
  encryptedValue: string;
  publicValue1: number;
  publicValue2: number;
  description: string;
  creator: string;
  timestamp: number;
  isVerified: boolean;
  decryptedValue: number;
}

const App: React.FC = () => {
  const { address, isConnected } = useAccount();
  const [loading, setLoading] = useState(true);
  const [salaries, setSalaries] = useState<SalaryData[]>([]);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [creatingSalary, setCreatingSalary] = useState(false);
  const [transactionStatus, setTransactionStatus] = useState<{ visible: boolean; status: "pending" | "success" | "error"; message: string; }>({ 
    visible: false, 
    status: "pending", 
    message: "" 
  });
  const [newSalaryData, setNewSalaryData] = useState({ name: "", salary: "", description: "" });
  const [selectedSalary, setSelectedSalary] = useState<SalaryData | null>(null);
  const [searchTerm, setSearchTerm] = useState("");
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 5;
  const [contractAddress, setContractAddress] = useState("");
  const [fhevmInitializing, setFhevmInitializing] = useState(false);
  const [showConnectPrompt, setShowConnectPrompt] = useState(false);
  const [stats, setStats] = useState({ total: 0, verified: 0, totalEncrypted: 0, averageSalary: 0 });

  const { status, initialize, isInitialized } = useFhevm();
  const { encrypt, isEncrypting } = useEncrypt();
  const { verifyDecryption, isDecrypting: fheIsDecrypting } = useDecrypt();

  useEffect(() => {
    const initFhevmAfterConnection = async () => {
      if (!isConnected) return;
      if (isInitialized) return;
      if (fhevmInitializing) return;
      
      try {
        setFhevmInitializing(true);
        await initialize();
      } catch (error) {
        console.error('Failed to initialize FHEVM:', error);
        setTransactionStatus({ 
          visible: true, 
          status: "error", 
          message: "FHEVM initialization failed." 
        });
        setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      } finally {
        setFhevmInitializing(false);
      }
    };

    initFhevmAfterConnection();
  }, [isConnected, isInitialized, initialize, fhevmInitializing]);

  useEffect(() => {
    const loadDataAndContract = async () => {
      try {
        await loadData();
        if (isConnected) {
          const contract = await getContractReadOnly();
          if (contract) setContractAddress(await contract.getAddress());
        }
      } catch (error) {
        console.error('Failed to load data:', error);
      } finally {
        setLoading(false);
      }
    };

    loadDataAndContract();
  }, [isConnected]);

  const loadData = async () => {
    setIsRefreshing(true);
    try {
      const contract = await getContractReadOnly();
      if (!contract) {
        setSalaries([]);
        return;
      }
      
      const businessIds = await contract.getAllBusinessIds();
      const salariesList: SalaryData[] = [];
      let totalEncrypted = 0;
      let totalDecrypted = 0;
      let verifiedCount = 0;
      
      for (const businessId of businessIds) {
        try {
          const businessData = await contract.getBusinessData(businessId);
          salariesList.push({
            id: businessId,
            name: businessData.name,
            encryptedValue: businessId,
            publicValue1: Number(businessData.publicValue1) || 0,
            publicValue2: Number(businessData.publicValue2) || 0,
            description: businessData.description,
            creator: businessData.creator,
            timestamp: Number(businessData.timestamp),
            isVerified: businessData.isVerified,
            decryptedValue: Number(businessData.decryptedValue) || 0
          });
          
          totalEncrypted++;
          if (businessData.isVerified) {
            verifiedCount++;
            totalDecrypted += Number(businessData.decryptedValue) || 0;
          }
        } catch (e) {
          console.error('Error loading business data:', e);
        }
      }
      
      setSalaries(salariesList);
      setStats({
        total: totalEncrypted,
        verified: verifiedCount,
        totalEncrypted: totalEncrypted,
        averageSalary: verifiedCount > 0 ? totalDecrypted / verifiedCount : 0
      });
    } catch (e) {
      console.error('Failed to load data from blockchain:', e);
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Failed to load data" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      setSalaries([]);
    } finally { 
      setIsRefreshing(false); 
    }
  };

  const handleCreateClick = () => {
    if (!isConnected) {
      setShowConnectPrompt(true);
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Connect wallet to create" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return;
    }
    
    if (!isInitialized || fhevmInitializing) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "FHEVM initializing" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return;
    }
    
    setShowCreateModal(true);
  };

  const createSalary = async () => {
    if (!isConnected || !address) { 
      setTransactionStatus({ visible: true, status: "error", message: "Connect wallet first" });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return; 
    }
    
    if (!isInitialized) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "FHEVM not initialized" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return;
    }
    
    setCreatingSalary(true);
    setTransactionStatus({ visible: true, status: "pending", message: "Creating salary with FHE..." });
    
    try {
      const contract = await getContractWithSigner();
      if (!contract) throw new Error("Failed to get contract");
      
      const salaryValue = parseInt(newSalaryData.salary) || 0;
      const businessId = `salary-${Date.now()}`;
      
      const encryptedResult = await encrypt(contractAddress, address, salaryValue);
      
      const tx = await contract.createBusinessData(
        businessId,
        newSalaryData.name,
        encryptedResult.encryptedData,
        encryptedResult.proof,
        0,
        0,
        newSalaryData.description
      );
      
      setTransactionStatus({ visible: true, status: "pending", message: "Waiting for confirmation..." });
      await tx.wait();
      
      setTransactionStatus({ visible: true, status: "success", message: "Salary created!" });
      setTimeout(() => {
        setTransactionStatus({ visible: false, status: "pending", message: "" });
      }, 2000);
      
      await loadData();
      setShowCreateModal(false);
      setNewSalaryData({ name: "", salary: "", description: "" });
    } catch (e: any) {
      const errorMessage = e.message?.includes("user rejected transaction") 
        ? "Transaction rejected" 
        : "Creation failed: " + (e.message || "Error");
      setTransactionStatus({ visible: true, status: "error", message: errorMessage });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
    } finally { 
      setCreatingSalary(false); 
    }
  };

  const handleDecryptClick = async (businessId: string) => {
    if (!isConnected) {
      setShowConnectPrompt(true);
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Connect wallet to decrypt" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return null;
    }
    
    if (!isInitialized) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "FHEVM not initialized" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return null;
    }
    
    return await decryptData(businessId);
  };

  const decryptData = async (businessId: string): Promise<number | null> => {
    if (!isConnected || !address) { 
      setTransactionStatus({ visible: true, status: "error", message: "Connect wallet first" });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return null; 
    }
    
    try {
      const contractRead = await getContractReadOnly();
      if (!contractRead) return null;
      
      const businessData = await contractRead.getBusinessData(businessId);
      if (businessData.isVerified) {
        const storedValue = Number(businessData.decryptedValue) || 0;
        
        setTransactionStatus({ 
          visible: true, 
          status: "success", 
          message: "Data already verified" 
        });
        setTimeout(() => {
          setTransactionStatus({ visible: false, status: "pending", message: "" });
        }, 2000);
        
        return storedValue;
      }
      
      const contractWrite = await getContractWithSigner();
      if (!contractWrite) return null;
      
      const encryptedValueHandle = await contractRead.getEncryptedValue(businessId);
      
      const result = await verifyDecryption(
        [encryptedValueHandle],
        contractAddress,
        (abiEncodedClearValues: string, decryptionProof: string) => 
          contractWrite.verifyDecryption(businessId, abiEncodedClearValues, decryptionProof)
      );
      
      setTransactionStatus({ visible: true, status: "pending", message: "Verifying decryption..." });
      
      const clearValue = result.decryptionResult.clearValues[encryptedValueHandle];
      
      await loadData();
      
      setTransactionStatus({ visible: true, status: "success", message: "Data decrypted!" });
      setTimeout(() => {
        setTransactionStatus({ visible: false, status: "pending", message: "" });
      }, 2000);
      
      return Number(clearValue);
      
    } catch (e: any) { 
      if (e.message?.includes("Data already verified")) {
        setTransactionStatus({ 
          visible: true, 
          status: "success", 
          message: "Data already verified" 
        });
        setTimeout(() => {
          setTransactionStatus({ visible: false, status: "pending", message: "" });
        }, 2000);
        
        await loadData();
        return null;
      }
      
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Decryption failed: " + (e.message || "Error") 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return null; 
    }
  };

  const checkAvailability = async () => {
    try {
      const contract = await getContractReadOnly();
      if (!contract) return;
      
      const isAvailable = await contract.isAvailable();
      if (isAvailable) {
        setTransactionStatus({ 
          visible: true, 
          status: "success", 
          message: "Contract is available" 
        });
        setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 2000);
      }
    } catch (e) {
      setTransactionStatus({ 
        visible: true, 
        status: "error", 
        message: "Availability check failed" 
      });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 2000);
    }
  };

  const filteredSalaries = salaries.filter(salary =>
    salary.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
    salary.description.toLowerCase().includes(searchTerm.toLowerCase()) ||
    salary.creator.toLowerCase().includes(searchTerm.toLowerCase())
  );

  const totalPages = Math.ceil(filteredSalaries.length / itemsPerPage);
  const startIndex = (currentPage - 1) * itemsPerPage;
  const paginatedSalaries = filteredSalaries.slice(startIndex, startIndex + itemsPerPage);

  if (loading) return (
    <div className="loading-screen">
      <div className="fhe-spinner"></div>
      <p>Loading encrypted salary system...</p>
    </div>
  );

  return (
    <div className="app-container">
      <header className="app-header">
        <div className="logo">
          <h1>Silent Salary Streamer</h1>
          <p>FHE Encrypted Payroll Management</p>
        </div>
        
        <div className="header-actions">
          <button 
            onClick={checkAvailability} 
            className="availability-btn"
          >
            Check Availability
          </button>
          <button 
            onClick={handleCreateClick} 
            className={`create-btn ${!isConnected || !isInitialized ? 'disabled' : ''}`}
            title={!isConnected ? "Connect wallet to create" : !isInitialized ? "FHEVM initializing..." : ""}
          >
            + New Salary Entry
          </button>
          <div className="wallet-connect-wrapper">
            <ConnectButton accountStatus="address" chainStatus="icon" showBalance={false}/>
          </div>
        </div>
      </header>
      
      {!isConnected && (
        <div className="connection-banner">
          <div className="banner-content">
            <span className="banner-icon">🔐</span>
            <div className="banner-text">
              <strong>Connect Wallet</strong> to initialize FHE SDK
            </div>
            <button 
              className="banner-close" 
              onClick={() => setShowConnectPrompt(false)}
            >
              ×
            </button>
          </div>
        </div>
      )}
      
      {showConnectPrompt && (
        <div className="modal-overlay">
          <div className="connect-prompt-modal">
            <div className="modal-header">
              <h2>Connect Wallet Required</h2>
              <button onClick={() => setShowConnectPrompt(false)} className="close-modal">&times;</button>
            </div>
            
            <div className="modal-body">
              <div className="connect-icon">🔐</div>
              <h3>Wallet Connection Required</h3>
              <p>To perform this action, you need to:</p>
              
              <div className="connect-steps">
                <div className="step">
                  <div className="step-number">1</div>
                  <div className="step-content">
                    <h4>Connect Wallet</h4>
                    <p>Connect your wallet using the button in the top right</p>
                  </div>
                </div>
                
                <div className="step">
                  <div className="step-number">2</div>
                  <div className="step-content">
                    <h4>Initialize FHE SDK</h4>
                    <p>FHEVM will initialize after connection</p>
                  </div>
                </div>
              </div>
              
              <div className="wallet-connect-center">
                <ConnectButton accountStatus="address" chainStatus="icon" showBalance={false}/>
              </div>
            </div>
            
            <div className="modal-footer">
              <button onClick={() => setShowConnectPrompt(false)} className="cancel-btn">Cancel</button>
            </div>
          </div>
        </div>
      )}
      
      <div className="dashboard-layout">
        <div className="sidebar">
          <div className="sidebar-section">
            <h3>Encryption Flow</h3>
            <div className="flow-item">
              <div className="flow-step">1</div>
              <div className="flow-desc">Encrypt Integer</div>
            </div>
            <div className="flow-item">
              <div className="flow-step">2</div>
              <div className="flow-desc">Store On-chain</div>
            </div>
            <div className="flow-item">
              <div className="flow-step">3</div>
              <div className="flow-desc">Decrypt Offline</div>
            </div>
            <div className="flow-item">
              <div className="flow-step">4</div>
              <div className="flow-desc">Verify On-chain</div>
            </div>
          </div>
          
          <div className="sidebar-section">
            <h3>Stats Overview</h3>
            <div className="stat-card">
              <div className="stat-label">Total Entries</div>
              <div className="stat-value">{stats.total}</div>
            </div>
            <div className="stat-card">
              <div className="stat-label">Verified</div>
              <div className="stat-value">{stats.verified}</div>
            </div>
            <div className="stat-card">
              <div className="stat-label">Avg Salary</div>
              <div className="stat-value">{stats.averageSalary.toFixed(2)}</div>
            </div>
          </div>
        </div>
        
        <div className="main-content">
          <div className="dashboard-grid">
            <div className="dashboard-card">
              <h2>Data Statistics</h2>
              <div className="stats-grid">
                <div className="stat-box">
                  <div className="stat-icon">🔐</div>
                  <div className="stat-content">
                    <div className="stat-title">Encrypted Data</div>
                    <div className="stat-number">{stats.totalEncrypted}</div>
                  </div>
                </div>
                <div className="stat-box">
                  <div className="stat-icon">✅</div>
                  <div className="stat-content">
                    <div className="stat-title">Verified Data</div>
                    <div className="stat-number">{stats.verified}</div>
                  </div>
                </div>
                <div className="stat-box">
                  <div className="stat-icon">📈</div>
                  <div className="stat-content">
                    <div className="stat-title">Avg Salary</div>
                    <div className="stat-number">{stats.averageSalary.toFixed(0)}</div>
                  </div>
                </div>
              </div>
            </div>
            
            <div className="dashboard-card">
              <h2>Smart Charts</h2>
              <div className="chart-container">
                <div className="chart-bar" style={{ height: '60%', animationDelay: '0.1s' }}></div>
                <div className="chart-bar" style={{ height: '80%', animationDelay: '0.2s' }}></div>
                <div className="chart-bar" style={{ height: '40%', animationDelay: '0.3s' }}></div>
                <div className="chart-bar" style={{ height: '70%', animationDelay: '0.4s' }}></div>
                <div className="chart-bar" style={{ height: '90%', animationDelay: '0.5s' }}></div>
              </div>
            </div>
          </div>
          
          <div className="data-section">
            <div className="section-header">
              <h2>Salary Data List</h2>
              <div className="header-controls">
                <div className="search-box">
                  <input 
                    type="text" 
                    placeholder="Search..." 
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                  />
                </div>
                <button 
                  onClick={loadData} 
                  className="refresh-btn" 
                  disabled={isRefreshing}
                >
                  {isRefreshing ? "Refreshing..." : "Refresh"}
                </button>
              </div>
            </div>
            
            <div className="data-table">
              <div className="table-header">
                <div>Name</div>
                <div>Description</div>
                <div>Creator</div>
                <div>Status</div>
                <div>Actions</div>
              </div>
              {paginatedSalaries.length === 0 ? (
                <div className="no-data">
                  <p>No salary data found</p>
                  <button 
                    className={`create-btn ${!isConnected || !isInitialized ? 'disabled' : ''}`}
                    onClick={handleCreateClick}
                    title={!isConnected ? "Connect wallet to create" : !isInitialized ? "FHEVM initializing..." : ""}
                  >
                    {!isConnected ? "Connect Wallet" : "Create First Entry"}
                  </button>
                </div>
              ) : paginatedSalaries.map((salary, index) => (
                <div className="table-row" key={index}>
                  <div>{salary.name}</div>
                  <div>{salary.description}</div>
                  <div className="creator-cell">{salary.creator.substring(0, 6)}...{salary.creator.substring(38)}</div>
                  <div>
                    <span className={`status-badge ${salary.isVerified ? 'verified' : 'pending'}`}>
                      {salary.isVerified ? 'Verified' : 'Pending'}
                    </span>
                  </div>
                  <div>
                    <button 
                      className="view-btn"
                      onClick={() => setSelectedSalary(salary)}
                    >
                      View
                    </button>
                    {!salary.isVerified && isConnected && (
                      <button 
                        className="decrypt-btn"
                        onClick={() => handleDecryptClick(salary.id)}
                        disabled={fheIsDecrypting}
                      >
                        Decrypt
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
            
            {filteredSalaries.length > itemsPerPage && (
              <div className="pagination">
                <button 
                  onClick={() => setCurrentPage(p => Math.max(1, p - 1))}
                  disabled={currentPage === 1}
                >
                  Previous
                </button>
                <span>Page {currentPage} of {totalPages}</span>
                <button 
                  onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))}
                  disabled={currentPage === totalPages}
                >
                  Next
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
      
      {showCreateModal && (
        <ModalCreateSalary 
          onSubmit={createSalary} 
          onClose={() => setShowCreateModal(false)} 
          creating={creatingSalary} 
          salaryData={newSalaryData} 
          setSalaryData={setNewSalaryData}
          isEncrypting={isEncrypting}
        />
      )}
      
      {selectedSalary && (
        <SalaryDetailModal 
          salary={selectedSalary} 
          onClose={() => setSelectedSalary(null)} 
          decryptData={() => handleDecryptClick(selectedSalary.id)}
          isDecrypting={fheIsDecrypting}
          isConnected={isConnected}
          isFhevmInitialized={isInitialized && !fhevmInitializing}
        />
      )}
      
      {transactionStatus.visible && (
        <div className="transaction-modal">
          <div className="transaction-content">
            <div className={`transaction-icon ${transactionStatus.status}`}>
              {transactionStatus.status === "pending" && <div className="fhe-spinner"></div>}
              {transactionStatus.status === "success" && <div className="success-icon">✓</div>}
              {transactionStatus.status === "error" && <div className="error-icon">✗</div>}
            </div>
            <div className="transaction-message">{transactionStatus.message}</div>
          </div>
        </div>
      )}
    </div>
  );
};

const ModalCreateSalary: React.FC<{
  onSubmit: () => void; 
  onClose: () => void; 
  creating: boolean;
  salaryData: any;
  setSalaryData: (data: any) => void;
  isEncrypting: boolean;
}> = ({ onSubmit, onClose, creating, salaryData, setSalaryData, isEncrypting }) => {
  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    const { name, value } = e.target;
    if (name === 'salary') {
      const intValue = value.replace(/[^\d]/g, '');
      setSalaryData({ ...salaryData, [name]: intValue });
    } else {
      setSalaryData({ ...salaryData, [name]: value });
    }
  };

  return (
    <div className="modal-overlay">
      <div className="create-salary-modal">
        <div className="modal-header">
          <h2>New Salary Entry</h2>
          <button onClick={onClose} className="close-modal">&times;</button>
        </div>
        
        <div className="modal-body">
          <div className="fhe-notice">
            <strong>FHE 🔐 Encryption</strong>
            <p>Salary data will be encrypted with FHE (Integer only)</p>
          </div>
          
          <div className="form-group">
            <label>Employee Name *</label>
            <input 
              type="text" 
              name="name" 
              value={salaryData.name} 
              onChange={handleChange} 
              placeholder="Enter name..." 
            />
          </div>
          
          <div className="form-group">
            <label>Salary Amount (Integer) *</label>
            <input 
              type="number" 
              name="salary" 
              value={salaryData.salary} 
              onChange={handleChange} 
              placeholder="Enter salary..." 
              step="1"
              min="0"
            />
            <div className="data-type-label">FHE Encrypted Integer</div>
          </div>
          
          <div className="form-group">
            <label>Description *</label>
            <textarea 
              name="description" 
              value={salaryData.description} 
              onChange={handleChange} 
              placeholder="Enter description..." 
              rows={3}
            />
          </div>
        </div>
        
        <div className="modal-footer">
          <button onClick={onClose} className="cancel-btn">Cancel</button>
          <button 
            onClick={onSubmit} 
            disabled={creating || isEncrypting || !salaryData.name || !salaryData.salary || !salaryData.description} 
            className="submit-btn"
          >
            {creating || isEncrypting ? "Encrypting..." : "Create Entry"}
          </button>
        </div>
      </div>
    </div>
  );
};

const SalaryDetailModal: React.FC<{
  salary: SalaryData;
  onClose: () => void;
  decryptData: () => Promise<number | null>;
  isDecrypting: boolean;
  isConnected: boolean;
  isFhevmInitialized: boolean;
}> = ({ salary, onClose, decryptData, isDecrypting, isConnected, isFhevmInitialized }) => {
  const [localDecrypted, setLocalDecrypted] = useState<number | null>(null);

  const handleDecrypt = async () => {
    if (!isConnected || !isFhevmInitialized) return;
    
    const result = await decryptData();
    if (result !== null) {
      setLocalDecrypted(result);
    }
  };

  return (
    <div className="modal-overlay">
      <div className="salary-detail-modal">
        <div className="modal-header">
          <h2>Salary Details</h2>
          <button onClick={onClose} className="close-modal">&times;</button>
        </div>
        
        <div className="modal-body">
          <div className="salary-info">
            <div className="info-item">
              <span>Employee Name:</span>
              <strong>{salary.name}</strong>
            </div>
            <div className="info-item">
              <span>Creator:</span>
              <strong>{salary.creator.substring(0, 6)}...{salary.creator.substring(38)}</strong>
            </div>
            <div className="info-item">
              <span>Date Created:</span>
              <strong>{new Date(salary.timestamp * 1000).toLocaleDateString()}</strong>
            </div>
            <div className="info-item">
              <span>Description:</span>
              <strong>{salary.description}</strong>
            </div>
          </div>
          
          <div className="data-section">
            <h3>Encrypted Salary Data</h3>
            
            <div className="data-row">
              <div className="data-label">Salary Amount:</div>
              <div className="data-value">
                {salary.isVerified && salary.decryptedValue ? 
                  `${salary.decryptedValue} (Verified)` : 
                  localDecrypted !== null ? 
                  `${localDecrypted} (Decrypted)` : 
                  "🔒 Encrypted"
                }
              </div>
              {!isConnected ? (
                <button 
                  className="decrypt-btn disabled"
                  title="Connect wallet to decrypt"
                >
                  🔐 Connect
                </button>
              ) : !isFhevmInitialized ? (
                <button 
                  className="decrypt-btn disabled"
                  title="FHEVM initializing"
                >
                  ⏳ Initializing
                </button>
              ) : (
                <button 
                  className={`decrypt-btn ${(salary.isVerified || localDecrypted !== null) ? 'decrypted' : ''}`}
                  onClick={handleDecrypt} 
                  disabled={isDecrypting}
                >
                  {isDecrypting ? (
                    "Decrypting..."
                  ) : salary.isVerified ? (
                    "✅ Verified"
                  ) : localDecrypted !== null ? (
                    "🔄 Re-verify"
                  ) : (
                    "🔓 Decrypt"
                  )}
                </button>
              )}
            </div>
            
            <div className="fhe-info">
              <div className="fhe-icon">🔐</div>
              <div>
                <strong>FHE Encryption Process</strong>
                <p>Data encrypted on-chain. Click "Decrypt" to perform offline decryption and on-chain verification.</p>
              </div>
            </div>
          </div>
        </div>
        
        <div className="modal-footer">
          <button onClick={onClose} className="close-btn">Close</button>
          {!salary.isVerified && isConnected && isFhevmInitialized && (
            <button 
              onClick={handleDecrypt} 
              disabled={isDecrypting}
              className="verify-btn"
            >
              {isDecrypting ? "Decrypting..." : "Decrypt & Verify"}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

export default App;