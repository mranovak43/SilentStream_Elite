pragma solidity ^0.8.24;

import { FHE, euint32, externalEuint32 } from "@fhevm/solidity/lib/FHE.sol";
import { ZamaEthereumConfig } from "@fhevm/solidity/config/ZamaConfig.sol";

contract SilentStreamElite is ZamaEthereumConfig {
    
    struct SalaryData {
        string employeeId;              
        euint32 encryptedSalary;        
        uint256 publicAllowance;        
        uint256 publicDeduction;        
        string department;              
        address manager;                
        uint256 timestamp;              
        uint32 decryptedSalary; 
        bool isVerified; 
    }
    

    mapping(string => SalaryData) public salaryData;
    
    string[] public employeeIds;
    
    event SalaryDataCreated(string indexed employeeId, address indexed manager);
    event DecryptionVerified(string indexed employeeId, uint32 decryptedSalary);
    
    constructor() ZamaEthereumConfig() {
    }
    
    function createSalaryData(
        string calldata employeeId,
        string calldata department,
        externalEuint32 encryptedSalary,
        bytes calldata inputProof,
        uint256 publicAllowance,
        uint256 publicDeduction,
        address manager
    ) external {
        require(bytes(salaryData[employeeId].employeeId).length == 0, "Salary data already exists");
        
        require(FHE.isInitialized(FHE.fromExternal(encryptedSalary, inputProof)), "Invalid encrypted input");
        
        salaryData[employeeId] = SalaryData({
            employeeId: employeeId,
            encryptedSalary: FHE.fromExternal(encryptedSalary, inputProof),
            publicAllowance: publicAllowance,
            publicDeduction: publicDeduction,
            department: department,
            manager: manager,
            timestamp: block.timestamp,
            decryptedSalary: 0,
            isVerified: false
        });
        
        FHE.allowThis(salaryData[employeeId].encryptedSalary);
        
        FHE.makePubliclyDecryptable(salaryData[employeeId].encryptedSalary);
        
        employeeIds.push(employeeId);
        
        emit SalaryDataCreated(employeeId, msg.sender);
    }
    
    function verifyDecryption(
        string calldata employeeId, 
        bytes memory abiEncodedClearValue,
        bytes memory decryptionProof
    ) external {
        require(bytes(salaryData[employeeId].employeeId).length > 0, "Salary data does not exist");
        require(!salaryData[employeeId].isVerified, "Data already verified");
        
        bytes32[] memory cts = new bytes32[](1);
        cts[0] = FHE.toBytes32(salaryData[employeeId].encryptedSalary);
        
        FHE.checkSignatures(cts, abiEncodedClearValue, decryptionProof);
        
        uint32 decodedValue = abi.decode(abiEncodedClearValue, (uint32));
        
        salaryData[employeeId].decryptedSalary = decodedValue;
        salaryData[employeeId].isVerified = true;
        
        emit DecryptionVerified(employeeId, decodedValue);
    }
    
    function getEncryptedSalary(string calldata employeeId) external view returns (euint32) {
        require(bytes(salaryData[employeeId].employeeId).length > 0, "Salary data does not exist");
        return salaryData[employeeId].encryptedSalary;
    }
    
    function getSalaryData(string calldata employeeId) external view returns (
        string memory department,
        uint256 publicAllowance,
        uint256 publicDeduction,
        address manager,
        uint256 timestamp,
        bool isVerified,
        uint32 decryptedSalary
    ) {
        require(bytes(salaryData[employeeId].employeeId).length > 0, "Salary data does not exist");
        SalaryData storage data = salaryData[employeeId];
        
        return (
            data.department,
            data.publicAllowance,
            data.publicDeduction,
            data.manager,
            data.timestamp,
            data.isVerified,
            data.decryptedSalary
        );
    }
    
    function getAllEmployeeIds() external view returns (string[] memory) {
        return employeeIds;
    }
    
    function isAvailable() public pure returns (bool) {
        return true;
    }
}