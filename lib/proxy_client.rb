# frozen_string_literal: true

require "faraday"
require "uri"

class ProxyClient
  # Hop-by-hop headers that should not be forwarded
  HOP_BY_HOP_HEADERS = %w[
    connection
    keep-alive
    proxy-authenticate
    proxy-authorization
    te
    trailers
    transfer-encoding
    upgrade
  ].freeze

  attr_reader :target_domain, :target_uri

  def initialize(target_domain)
    @target_domain = target_domain
    @target_uri = URI.parse(target_domain)
    @connection = build_connection
  end

  # Forward a request to the target domain
  # Returns a hash with :status, :headers, :body
  def forward(request_record)
    http_method = request_record.http_method.downcase.to_sym
    path = request_record.full_path
    headers = filter_headers(request_record.headers_hash)
    body = request_record.body

    response = @connection.run_request(http_method, path, body, headers)

    {
      status: response.status,
      headers: response.headers.to_h,
      body: response.body
    }
  rescue Faraday::Error => e
    {
      status: 502,
      headers: { "Content-Type" => "text/plain" },
      body: "Proxy Error: #{e.message}"
    }
  end

  private

  def build_connection
    Faraday.new(url: target_domain, :ssl => {:verify => false}) do |faraday|
      faraday.options.timeout = 30
      faraday.options.open_timeout = 10
      # Don't follow redirects - pass them through
      faraday.adapter Faraday.default_adapter
    end
  end

  # Filter and transform headers for forwarding
  def filter_headers(headers)
    filtered = {}

    headers.each do |key, value|
      # Skip hop-by-hop headers
      # next if HOP_BY_HOP_HEADERS.include?(key.downcase)

      # Replace Host header with target domain's host
      if key.downcase == "host"
        filtered[key] = target_uri.host
        filtered[key] += ":#{target_uri.port}" if target_uri.port && ![80, 443].include?(target_uri.port)
      else
        filtered[key] = value
      end
    end

    filtered
  end
end
