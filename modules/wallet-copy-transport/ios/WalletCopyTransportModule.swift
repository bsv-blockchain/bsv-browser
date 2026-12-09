import ExpoModulesCore
import Foundation
import Network

/// Copy from BSV Desktop (docs/copy-to-phone.md §4.2): find the desktop's one-time Bonjour
/// instance (`_bsvcopy._tcp`) on the local network or over AWDL (`includePeerToPeer`), connect
/// to it with TCP, and carry 4-byte big-endian length-prefixed frames. The frames are Noise
/// messages: this module never sees plaintext. It connects only to a private or link-local
/// address: a copy never leaves the room.
public class WalletCopyTransportModule: Module {
  private let queue = DispatchQueue(label: "bsv.walletcopy")
  private var connections: [String: NWConnection] = [:]
  private static let serviceType = "_bsvcopy._tcp"
  private static let maxFrame = 65535

  public func definition() -> ModuleDefinition {
    Name("WalletCopyTransport")
    Events("onFrame", "onClose")

    /// Find `instance` and connect. Resolves with { id, address }; rejects "not-found",
    /// "not-local" or "failed".
    AsyncFunction("connect") { (instance: String, timeoutMs: Int, promise: Promise) in
      self.queue.async { self.connect(instance: instance, timeoutMs: timeoutMs, promise: promise) }
    }

    AsyncFunction("send") { (id: String, base64: String, promise: Promise) in
      self.queue.async {
        guard let conn = self.connections[id], let body = Data(base64Encoded: base64), !body.isEmpty, body.count <= Self.maxFrame else {
          promise.resolve(false); return
        }
        var frame = Data(count: 4)
        let n = UInt32(body.count).bigEndian
        withUnsafeBytes(of: n) { frame.replaceSubrange(0..<4, with: $0) }
        frame.append(body)
        conn.send(content: frame, completion: .contentProcessed { error in promise.resolve(error == nil) })
      }
    }

    Function("close") { (id: String) in
      self.queue.async { self.finish(id, reason: "closed") }
    }
  }

  private func parameters() -> NWParameters {
    let params = NWParameters.tcp
    params.includePeerToPeer = true // AWDL: a Mac and an iPhone with no router between them
    return params
  }

  private func connect(instance: String, timeoutMs: Int, promise: Promise) {
    var settled = false
    let browser = NWBrowser(for: .bonjour(type: Self.serviceType, domain: nil), using: parameters())
    let settle: (Result<[String: String], Error>) -> Void = { result in
      guard !settled else { return }
      settled = true
      browser.cancel()
      switch result {
      case .success(let value): promise.resolve(value)
      case .failure(let error): promise.reject("WALLET_COPY", error.localizedDescription)
      }
    }
    let fail = { (code: String) in settle(.failure(NSError(domain: "WalletCopyTransport", code: 1, userInfo: [NSLocalizedDescriptionKey: code]))) }

    browser.browseResultsChangedHandler = { results, _ in
      guard !settled, let match = results.first(where: {
        if case let .service(name, _, _, _) = $0.endpoint { return name == instance }
        return false
      }) else { return }
      let id = UUID().uuidString
      let conn = NWConnection(to: match.endpoint, using: self.parameters())
      conn.stateUpdateHandler = { state in
        switch state {
        case .ready:
          if settled { conn.cancel(); return } // too late: the caller has given up
          guard let remote = conn.currentPath?.remoteEndpoint, let address = Self.localAddress(remote) else {
            conn.cancel(); fail("not-local"); return
          }
          self.connections[id] = conn
          self.readFrame(id, conn)
          settle(.success(["id": id, "address": address]))
        case .failed, .cancelled:
          if !settled { fail("failed") } else { self.finish(id, reason: "closed") }
        default: break
        }
      }
      conn.start(queue: self.queue)
    }
    browser.stateUpdateHandler = { state in if case .failed = state { fail("failed") } }
    browser.start(queue: queue)
    queue.asyncAfter(deadline: .now() + .milliseconds(max(1000, timeoutMs))) { fail("not-found") }
  }

  /// The peer's address when it is private, link-local or AWDL; nil otherwise.
  private static func localAddress(_ endpoint: NWEndpoint) -> String? {
    guard case let .hostPort(host, _) = endpoint else { return nil }
    switch host {
    case .ipv4(let v4):
      let b = [UInt8](v4.rawValue)
      let ok = b[0] == 10 || (b[0] == 172 && (16...31).contains(b[1])) || (b[0] == 192 && b[1] == 168) || (b[0] == 169 && b[1] == 254)
      return ok ? "\(v4)" : nil
    case .ipv6(let v6):
      let b = [UInt8](v6.rawValue)
      let linkLocal = b[0] == 0xfe && (b[1] & 0xc0) == 0x80
      let uniqueLocal = (b[0] & 0xfe) == 0xfc
      return linkLocal || uniqueLocal ? "\(v6)" : nil
    default:
      return nil
    }
  }

  private func readFrame(_ id: String, _ conn: NWConnection) {
    conn.receive(minimumIncompleteLength: 4, maximumLength: 4) { header, _, _, error in
      guard error == nil, let header, header.count == 4 else { self.finish(id, reason: "closed"); return }
      let length = Int(header.withUnsafeBytes { $0.load(as: UInt32.self).bigEndian })
      guard length > 0, length <= Self.maxFrame else { self.finish(id, reason: "bad-frame"); return }
      conn.receive(minimumIncompleteLength: length, maximumLength: length) { body, _, _, error in
        guard error == nil, let body, body.count == length else { self.finish(id, reason: "closed"); return }
        self.sendEvent("onFrame", ["id": id, "data": body.base64EncodedString()])
        self.readFrame(id, conn)
      }
    }
  }

  private func finish(_ id: String, reason: String) {
    guard let conn = connections.removeValue(forKey: id) else { return }
    conn.cancel()
    sendEvent("onClose", ["id": id, "reason": reason])
  }
}
