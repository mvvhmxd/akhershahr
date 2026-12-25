import Foundation
import Security

/// Proof that this device opened a room. The token is a secret: never log it, or put it in a URL or an error.
struct HostCredential: Codable, Equatable, Sendable {
    var code: String
    var token: String
}

protocol HostTokenStore: Sendable {
    func load() -> HostCredential?
    func save(_ credential: HostCredential)
}

/// One Keychain item, replaced each time a room is opened (the web client also keeps one).
struct KeychainHostTokenStore: HostTokenStore {
    var service = "GameNet.roomhost"

    private var query: [String: Any] {
        [kSecClass as String: kSecClassGenericPassword, kSecAttrService as String: service, kSecAttrAccount as String: "host"]
    }

    func load() -> HostCredential? {
        var q = query
        q[kSecReturnData as String] = true
        q[kSecMatchLimit as String] = kSecMatchLimitOne
        var out: CFTypeRef?
        guard SecItemCopyMatching(q as CFDictionary, &out) == errSecSuccess, let data = out as? Data else { return nil }
        return try? JSONDecoder().decode(HostCredential.self, from: data)
    }

    func save(_ credential: HostCredential) {
        guard let data = try? JSONEncoder().encode(credential) else { return }
        SecItemDelete(query as CFDictionary)
        var q = query
        q[kSecValueData as String] = data
        #if os(iOS)
        q[kSecAttrAccessible as String] = kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
        #endif
        SecItemAdd(q as CFDictionary, nil) // on failure the client still holds the token in memory
    }

    func delete() {
        SecItemDelete(query as CFDictionary)
    }
}
