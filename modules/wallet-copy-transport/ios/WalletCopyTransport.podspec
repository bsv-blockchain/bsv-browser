Pod::Spec.new do |s|
  s.name           = 'WalletCopyTransport'
  s.version        = '1.0.0'
  s.summary        = 'Finds BSV Desktop on the local network or over AWDL and carries wallet copy frames'
  s.description    = 'Bonjour browse for one _bsvcopy._tcp instance (includePeerToPeer), a TCP connection to it, 4-byte length-prefixed frames. Local and link-local peers only.'
  s.author         = 'BSV Association'
  s.homepage       = 'https://github.com/bsv-blockchain/bsv-browser'
  s.license        = 'Apache-2.0'
  s.platforms      = { :ios => '15.1' }
  s.source         = { git: '' }
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.source_files   = '**/*.{h,m,swift}'
  s.swift_version  = '5.9'
end
